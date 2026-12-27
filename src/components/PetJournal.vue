<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { getPetJournal, recordPetWeight } from '@/api/user'
import { buildStoreDates } from '@/lib/storeTime'
import { adaptPet } from '@/adapters/profile'
import FormField from './FormField.vue'
import IconSvg from './IconSvg.vue'

const props = defineProps({ openWeight: Boolean, pet: { type: Object, required: true } })
const emit = defineEmits(['updated', 'reload', 'remove', 'busy'])
const journal = ref(null)
const error = ref('')
const loading = ref(false)
const saving = ref(false)
const outdated = ref(false)
const date = ref(buildStoreDates(1)[0].date)
const weight = ref('')
const editing = ref(false)
const complete = ref([])
const weightInput = ref(null)
let openInitially = props.openWeight
const expanded = ref(false)
const message = ref('')
const existing = computed(() => journal.value?.weights.find(item => item.measured_on === date.value))
const rows = computed(() => journal.value?.weights || [])
const latest = computed(() => rows.value.slice(0, 12).reverse())
const change = computed(() => {
  if (rows.value.length < 2) return ''
  const delta = Number((rows.value[0].weight - rows.value[1].weight).toFixed(3))
  return delta ? '较上次 ' + (delta > 0 ? '+' : '') + delta + ' kg' : '与上次相同'
})
// Position measurements by calendar day, not by array index.
const points = computed(() => {
  if (!latest.value.length) return []
  const values = latest.value.map(item => item.weight)
  const dates = latest.value.map(item => Date.parse(item.measured_on))
  const min = Math.min(...values)
  const max = Math.max(...values)
  return values.map((value, i) => ({
    x: 8 + (dates[i] - dates[0]) / (dates.at(-1) - dates[0] || 1) * 304,
    y: max === min ? 44 : 74 - (value - min) / (max - min) * 60,
    title: latest.value[i].measured_on + ' · ' + value + ' kg'
  }))
})

let sequence = 0
async function load(more = false) {
  const request = ++sequence
  loading.value = true
  error.value = ''
  if (!more) {
    journal.value = null
    editing.value = false
    outdated.value = false
    message.value = ''
    weight.value = ''
    date.value = buildStoreDates(1)[0].date
  }
  try {
    const data = await getPetJournal(props.pet.id, more ? rows.value.at(-1).measured_on : undefined)
    if (request !== sequence) return
    if (data.revision !== props.pet.revision) {
      outdated.value = true
      error.value = '档案有新变化，请刷新后查看'
      return
    }
    journal.value = more ? { ...data, weights: [...rows.value, ...data.weights] } : data
    if (openInitially) {
      openInitially = false
      edit(existing.value)
      await nextTick()
      weightInput.value?.focus()
    }
  } catch (reason) {
    if (request === sequence) error.value = reason.message || '记录加载失败'
  } finally {
    if (request === sequence) loading.value = false
  }
}
watch(() => props.pet.id, () => load(), { immediate: true })
function edit(row) {
  complete.value = []
  expanded.value = false
  editing.value = true
  date.value = row?.measured_on || buildStoreDates(1)[0].date
  weight.value = row?.weight ?? ''
  message.value = ''
}
async function save() {
  if (loading.value || saving.value || outdated.value || !date.value || !(Number(weight.value) > 0)) return
  saving.value = true
  emit('busy', true)
  error.value = ''
  try {
    const checked = date.value === journal.value.today ? journal.value.weightPlans
      .filter(plan => complete.value.includes(plan.id)).map(({ id, revision }) => ({ id, revision })) : []
    const result = await recordPetWeight(props.pet.id, {
      revision: journal.value.revision, previous: existing.value?.weight ?? null,
      date: date.value, weight: Number(weight.value), complete: checked
    })
    journal.value = result.journal
    emit('updated', adaptPet(result.item))
    message.value = '已记录 ' + date.value + ' · ' + weight.value + ' kg' + (checked.length ? '，已同步完成 ' + checked.length + ' 项计划' : '')
    editing.value = false
  } catch (reason) {
    error.value = reason.message || '保存失败，请重试'
    outdated.value = [404, 409].includes(reason.status)
  } finally {
    emit('busy', false)
    saving.value = false
  }
}
</script>

<template>
  <section class="journal" aria-label="成长记录">
    <p v-if="loading && !journal" role="status">正在读取成长记录…</p>
    <p v-if="error" role="alert">
      {{ error }} <button type="button" @click="outdated ? emit('reload') : load(!!journal)">重新加载</button>
    </p>
    <template v-if="journal">
      <header>
        <h2>体重记录</h2>
        <button v-if="!editing" type="button" :disabled="loading || outdated" @click="edit()">＋ 记体重</button>
      </header>
      <p v-if="message" role="status">{{ message }}</p>
      <form v-if="editing" @submit.prevent="save">
        <FormField label="测量日期" required>
          <input v-model="date" type="date" :max="buildStoreDates(1)[0].date" :min="pet.birthday || undefined" required :disabled="saving" />
        </FormField>
        <FormField label="体重 (kg)" required>
          <input ref="weightInput" v-model="weight" type="number" step="any" inputmode="decimal" min="0" placeholder="输入体重" required :disabled="saving" />
        </FormField>
        <p v-if="existing">当天已记录 {{ existing.weight }} kg，确认后将替换该值。</p>
        <p v-else>按北京时间记录，每天保留一个数值。</p>
        <template v-if="date === journal.today">
          <label v-for="plan in journal.weightPlans" :key="plan.id" class="also-complete">
            <input v-model="complete" type="checkbox" :value="plan.id" :disabled="saving" />
            同步完成「{{ plan.title }}」
          </label>
        </template>
        <footer>
          <button type="button" class="button-secondary" :disabled="saving" @click="editing = false">取消</button>
          <button class="button-primary" :disabled="!date || !(weight > 0) || saving || outdated || loading">
            {{ saving ? '保存中…' : existing ? '确认替换' : '保存体重' }}
          </button>
        </footer>
      </form>
      <div v-if="latest.length" class="weight">
        <p>最近一次 <strong>{{ rows[0].weight }} kg</strong> {{ change }}</p>
        <template v-if="latest.length > 1">
          <svg viewBox="0 0 320 88" role="img" :aria-label="'最近 ' + points.length + ' 次测量趋势，下方可查看各次记录'">
            <path d="M8 14H312M8 44H312M8 74H312" stroke="currentColor" opacity=".18" stroke-dasharray="4 3" />
            <polyline :points="points.map(p => p.x + ',' + p.y).join(' ')" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" />
            <circle v-for="point in points" :key="point.title" :cx="point.x" :cy="point.y" fill="white" r="3" stroke="currentColor" stroke-width="2">
              <title>{{ point.title }}</title>
            </circle>
          </svg>
          <footer><span>{{ latest[0].measured_on }}</span><span>{{ rows[0].measured_on }}</span></footer>
        </template>
        <details :open="expanded" @toggle="expanded = $event.target.open">
          <summary>查看测量明细</summary>
          <div v-for="row in rows" :key="row.measured_on" class="record">
            <time>{{ row.measured_on }}</time><b>{{ row.weight }} kg</b>
            <button type="button" :disabled="loading || saving || outdated" @click="edit(row)">修改</button>
          </div>
          <button v-if="journal.hasMore" :disabled="loading || saving || outdated" @click="load(true)">更早的记录</button>
        </details>
      </div>
      <p v-else>档案体重 {{ pet.weight }} kg。记下测量日期和体重后，就可以查看变化。</p>
      <header>
        <h2>到店记录</h2>
        <RouterLink :to="{ path: '/service', query: { pet: pet.type } }">预约服务 →</RouterLink>
      </header>
      <p v-if="!journal.visits.length">还没有待服务或已完成的预约</p>
      <RouterLink v-for="visit in journal.visits" :key="visit.id" class="visit" :to="'/bookings/' + visit.id">
        <span>{{ visit.service_title_snapshot }}<small>{{ visit.booking_date }} · {{ visit.time_slot_label_snapshot }}</small></span>
        <span>{{ visit.status_label }}</span><IconSvg name="arrow-right" :size="15" />
      </RouterLink>
      <p v-if="journal.counts.pending">还有 {{ journal.counts.pending }} 次待服务预约，完成或取消后可归档。</p>
      <footer v-else>
        <button :disabled="saving || outdated" type="button" @click="emit('remove', 'archive')">归档并保留记录</button>
        <button v-if="!journal.counts.total && !journal.counts.care" type="button" class="danger" :disabled="saving || outdated" @click="emit('remove', 'delete')">删除档案</button>
      </footer>
    </template>
  </section>
</template>

<style scoped>
.journal { display: grid; gap: 12px; padding: 12px 0; font-size: 14px; overflow-wrap: anywhere; }
h2 { font-size: 18px; }
header, footer, .record, .visit { display: flex; gap: 10px; justify-content: space-between; align-items: center; }
header, .record { flex-wrap: wrap; }
p, small { color: var(--color-text-soft); line-height: 1.65; }
small { display: block; font-size: 13px; margin-top: 4px; }
button, header a, summary { color: var(--color-primary-deep); font-weight: 600; min-height: 40px; line-height: 40px; cursor: pointer; }
button.button-primary { color: white; }
.danger, [role=alert] { color: var(--color-danger); }
form, .weight { display: grid; gap: 10px; padding: 16px; border: 1px solid var(--color-border); border-radius: 20px; }
form button { flex: 1; }
form input { min-width: 0; }
.also-complete { display: flex; align-items: center; gap: 9px; min-height: 40px; cursor: pointer; }
.also-complete input { appearance: auto; width: 19px; height: 19px; flex: none; accent-color: var(--color-primary); }
.weight { background: var(--color-surface-warm); border: none; }
.weight strong { font-size: 20px; margin: 0 6px; color: var(--color-text); }
.weight svg { width: 100%; max-height: 135px; color: var(--color-primary-deep); }
.weight footer { font-size: 13px; color: var(--color-text-soft); }
.visit { padding: 10px 0; border-bottom: 1px solid var(--color-border-soft); }
.visit span:first-child { flex: 1; font-weight: 600; }
</style>
