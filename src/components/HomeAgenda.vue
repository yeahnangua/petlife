<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { getOpenings } from '@/api/public'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'
import { buildStoreDates, slotText } from '@/lib/storeTime'
import { firstOpening } from '@/lib/home'
import IconSvg from './IconSvg.vue'

const profile = useProfileStore()
const auth = useAuthStore()
const user = computed(() => auth.user?.id)
const calendar = ref(null)
const today = ref(buildStoreDates(1)[0].date)
const nearest = computed(() => firstOpening(calendar.value, profile.activePetType))
const info = computed(() => user.value && profile.profile?.id === user.value ? profile.profile : null)
const dateText = computed(() => today.value.slice(5).replace('-', ' / '))
const actions = computed(() => {
  const { care, visit, pickup } = info.value || {}
  const rows = []
  if (pickup) rows.push(['box', '到店自提', pickup.store, '/orders/' + encodeURIComponent(pickup.id)])
  if (visit && visit.date >= today.value) {
    const time = slotText({ start: visit.start_snapshot, label: visit.time_slot_label_snapshot })
    rows.push(['clock', (visit.date === today.value ? '今天' : visit.date.slice(5)) + ' ' + time,
      visit.pet + ' · ' + visit.title, '/bookings/' + encodeURIComponent(visit.id)])
  }
  if (care?.overdue || care?.today) {
    rows.push(['calendar', '照护待办', [care.today && '今天 ' + care.today + ' 件', care.overdue && '逾期 ' + care.overdue + ' 件']
      .filter(Boolean).join(' · '), '/care'])
  }
  const next = nearest.value
  rows.push(next ? ['clock', next.time, next.store + ' · 可约', next.to]
    : ['clock', '按时间预约', '查看门店空位', '/openings'])
  if (user.value) rows.push(['cart', '常购清单', '按上次规格补货', '/replenishment'])
  else rows.push(['heart', '最近浏览', '继续挑选好物', '/collection?show=recent'])
  rows.push(['calendar', '养宠日历', '安排照护提醒', '/care'])
  return rows.slice(0, 3)
})
let request, timer
async function refresh() {
  if (document.hidden) return
  today.value = buildStoreDates(1)[0].date
  request?.abort()
  const task = request = new AbortController()
  try {
    const data = await getOpenings(task.signal)
    if (!task.signal.aborted) {
      today.value = data.dates[0]
      calendar.value = data
    }
  } catch {
    if (!task.signal.aborted) calendar.value = null
  }
}
function refreshMember() {
  if (user.value && !document.hidden) profile.fetchProfile()
}
function resume() {
  refreshMember()
  refresh()
}
watch(user, refreshMember, { immediate: true })
onMounted(() => {
  refresh()
  document.addEventListener('visibilitychange', resume)
  timer = window.setInterval(refresh, 60000)
})
onBeforeUnmount(() => {
  request?.abort()
  clearInterval(timer)
  document.removeEventListener('visibilitychange', resume)
})
</script>

<template>
  <aside class="agenda" aria-label="养宠速览">
    <header>
      <h2>{{ user ? '我的日程' : '养宠生活' }}</h2>
      <time :datetime="today">{{ dateText }}</time>
      <IconSvg name="paw" :size="88" :stroke="1.3" />
    </header>
    <RouterLink v-for="([icon, title, note, to], index) in actions" :key="index" :to="to">
      <i><IconSvg :name="icon" :size="20" /></i>
      <span><strong>{{ title }}</strong><small>{{ note }}</small></span>
      <IconSvg class="next" name="arrow-right" :size="16" />
    </RouterLink>
  </aside>
</template>

<style scoped>
.agenda { display: grid; grid-template-rows: auto repeat(3, minmax(0,1fr)); background: #204d41; color: #fffefa;
  border-radius: clamp(20px, 2.1vw, 30px); padding: clamp(12px, 1.5vw, 23px) clamp(16px, 2vw, 26px) 10px;
  overflow: hidden; min-width: 0; }
header, a, i { display: flex; align-items: center; gap: 12px; }
header { position: relative; padding-bottom: 8px; }
h2 { font-size: clamp(18px, 1.6vw, 23px); }
time { font: 800 15px var(--font-display); color: #ffdf9d; }
header svg { position: absolute; right: 0; top: -26px; opacity: .09; transform: rotate(24deg); pointer-events: none; }
a { min-width: 0; padding-block: 7px; border-radius: 8px; }
a + a { border-top: 1px solid #ffffff29; }
i { justify-content: center; flex: none; width: 39px; height: 39px; border-radius: 14px; background: #ffe7b5; color: #304435; }
a:nth-of-type(2) i { background: #ffceba; }
a:nth-of-type(3) i { background: #cef0dd; }
span { min-width: 0; }
strong, small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
strong { font-size: clamp(15px, 1.2vw, 18px); }
small { font-size: 13px; color: #d2e7dd; }
.next { flex: none; margin-left: auto; transition: transform .2s; }
a:hover .next { transform: translateX(3px); }
a:focus-visible { outline-color: #ffdf9d; }
@media (max-width: 999px) {
  .agenda { display: flex; border-radius: 19px; padding: 12px; gap: 12px; }
  header, .next { display: none; }
  a { flex: 1; padding: 0; gap: 9px; justify-content: center; }
  a + a { border: 0; border-left: 1px solid #ffffff38; padding-left: 10px; border-radius: 0; }
}
@media (max-width: 650px) {
  .agenda { padding: 12px; gap: 8px; }
  a { justify-content: start; gap: 7px; }
  a:last-child { display: none; }
  strong { font-size: 14px; }
  small { font-size: 12px; }
  i { width: 33px; height: 33px; border-radius: 12px; }
}
@media (max-width: 369px) { i { display: none; } }
</style>
