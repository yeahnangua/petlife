import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getCareCalendar, saveCarePlan, updateCarePlan } from '@/api/care'
import { birthdays, dayOffset, kinds, monthOffset, validDay } from '@/lib/care'
import { useProfileStore } from '@/stores/profile'
import { useInboxStore } from '@/stores/inbox'
import { useToast } from './useToast'

export function useCareCalendar() {
  const route = useRoute()
  const router = useRouter()
  const toast = useToast()
  const inbox = useInboxStore()
  const profile = useProfileStore()
  const calendar = ref()
  const today = computed(() => calendar.value?.today)
  const day = ref('')
  const pet = ref('')
  const editor = ref()
  const removing = ref()
  const loading = ref(true)
  const busy = ref(false)
  const error = ref('')
  const conflict = ref(false)
  const petMap = computed(() => new Map(calendar.value?.pets.map(p => [p.id, p])))
  const matches = item => !pet.value || pet.value === item.pet_id
  const plans = computed(() => calendar.value.plans.filter(matches))
  const entries = computed(() => {
    const years = new Set([day.value, today.value].flatMap(date => {
      const year = Number(date.slice(0, 4))
      return [year - 1, year, year + 1]
    }))
    return [
      ...plans.value,
      ...calendar.value.visits.filter(matches).map(v => ({ ...v, kind: 'visit' })),
      ...[...years].flatMap(year => birthdays(calendar.value.pets.filter(matches), year))
    ].sort((a,b) => a.due_on.localeCompare(b.due_on))
  })
  const history = computed(() => calendar.value.done.filter(matches))
  const markers = computed(() => {
    const map = new Map()
    function mark(date, type) {
      if (!map.has(date)) map.set(date, [])
      map.get(date).push(type)
    }
    for (const item of entries.value) {
      mark(item.due_on, item.status === 'completed' ? 'done' : kinds[item.kind] ? 'plan' : item.kind)
    }
    for (const item of history.value) mark(item.done_on, 'done')
    return map
  })
  const onDay = computed(() => entries.value.filter(item => item.due_on === day.value))
  const completed = computed(() => history.value.filter(item => item.done_on === day.value))
  const late = computed(() => plans.value.filter(item => item.due_on < today.value))
  const dueToday = computed(() => plans.value.filter(item => item.due_on === today.value))
  const upcoming = computed(() => entries.value.filter(item =>
    item.due_on > today.value && item.status !== 'completed' &&
    (item.kind !== 'birthday' || item.due_on <= monthOffset(today.value, 12))))
  const count = computed(() => late.value.length + dueToday.value.length)

  let sequence = 0
  let timer
  function syncLocation() {
    if (route.name !== 'care' || !day.value) return
    const query = { pet: pet.value || undefined, day: day.value === today.value ? undefined : day.value }
    if (route.query.line && !calendar.value.pets.length) query.line = route.query.line
    const location = { path: '/care', query }
    if (router.resolve(location).fullPath !== route.fullPath) router.replace(location)
  }
  function selectPet(id) {
    pet.value = id
    syncLocation()
  }
  function create(kind = 'other', source) {
    if (busy.value || loading.value) return
    error.value = ''
    editor.value = {
      kind, title: source ? ('补货 · ' + source.title).slice(0, 60) : kinds[kind].suggestion,
      due_on: source ? dayOffset(today.value, 30) : day.value < today.value ? today.value : day.value,
      pet_id: pet.value || petMap.value.get(profile.preferredPetId)?.id || calendar.value.pets[0].id,
      order_item_id: source?.id, product: source?.title, spec: source?.spec
    }
  }
  function apply(data, date) {
    calendar.value = data
    inbox.careDue = data.plans.filter(item => item.due_on <= data.today).length
    day.value = date || data.today
    if (!petMap.value.has(pet.value)) pet.value = ''
    syncLocation()
    clearTimeout(timer)
    const midnight = Date.parse(dayOffset(data.today, 1) + 'T00:00:00+08:00')
    timer = setTimeout(refresh, Math.max(60000, midnight - Date.now() + 500))
  }
  async function load(date = day.value, initial = false) {
    if (busy.value) return
    const key = ++sequence
    const line = initial && typeof route.query.line === 'string' ? route.query.line : undefined
    loading.value = true
    error.value = ''
    try {
      const data = await getCareCalendar(date?.slice(0, 7) || undefined, line)
      if (key !== sequence) return
      conflict.value = false
      editor.value = null
      if (initial && typeof route.query.pet === 'string') pet.value = route.query.pet
      apply(data, date)
      loading.value = false
      if (line && data.pets.length) {
        if (data.source) create('restock', data.source)
        else toast.error('未找到可关联的已完成订单商品')
      }
    } catch (reason) {
      if (key === sequence) error.value = reason.message || '日历暂时无法加载'
    } finally {
      if (key === sequence) loading.value = false
    }
  }
  function selectDate(date) {
    if (busy.value || !validDay(date)) return
    if (calendar.value.month !== date.slice(0, 7)) return load(date)
    ++sequence
    loading.value = false
    day.value = date
    syncLocation()
  }
  async function change(action, item) {
    if (busy.value || loading.value) return
    const key = ++sequence
    error.value = ''
    removing.value = null
    busy.value = true
    try {
      const data = action === 'save' ? await saveCarePlan(item) : await updateCarePlan(action, item, calendar.value.month)
      if (key !== sequence) return
      if (action === 'save' && pet.value) pet.value = item.pet_id
      editor.value = null
      conflict.value = false
      apply(data, data.focus || day.value)
      toast.success(({ save: '计划已保存', delete: '计划已删除', undo: '已撤销完成', complete: '已完成', postpone: '已移至明天' })[action])
    } catch (reason) {
      if (key !== sequence) return
      error.value = reason.message || '操作未完成，请重试'
      conflict.value = [409,404].includes(reason.status)
    } finally {
      if (key === sequence) busy.value = false
    }
  }
  function reload() {
    const initial = !calendar.value
    const date = initial && validDay(route.query.day) ? route.query.day : day.value
    load(date === today.value ? '' : date, initial)
  }
  function refresh() {
    if (!document.hidden && !editor.value && !removing.value && !busy.value && !loading.value) reload()
  }
  onMounted(() => {
    reload()
    document.addEventListener('visibilitychange', refresh)
  })
  onBeforeUnmount(() => {
    ++sequence
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', refresh)
  })

  return { calendar, today, day, pet, petMap, upcoming, count, late, onDay, completed, markers, editor, removing,
    conflict, error, busy, loading, selectDate, selectPet, create, change, reload }
}
