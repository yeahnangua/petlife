<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { canExpand, describePlan, isSelectable, previewLimits } from '@/utils/schedule'

const props = defineProps({
  days: { type: Array, required: true },
  saving: Boolean
})
const emit = defineEmits(['review'])
const chosen = ref(new Set())
const action = ref('change')
const limit = ref(4)
const maxExtra = ref(1)
const extraInput = ref(null)
const demand = computed(() => action.value === 'demand')
const capacity = computed(() => {
  if (action.value === 'pause') return 0
  if (action.value === 'restore') return null
  if (action.value === 'change') return limit.value || undefined
})
function editable(slot) {
  return demand.value ? canExpand(slot) : isSelectable(slot)
}
const days = computed(() => props.days.map(day => {
  const cells = day.slots.map(slot => ({ key: day.date + '/' + slot.id, date: day.date, slot }))
  return { ...day, cells, options: cells.filter(row => editable(row.slot)) }
}))
const queues = computed(() => days.value.flatMap(day => day.cells.filter(row => canExpand(row.slot))))
const totals = computed(() => {
  const week = { available: 0, held: 0, waiting: 0 }
  for (const day of days.value) {
    week.available += day.available ?? 0
    for (const slot of day.slots) {
      week.held += slot.held ?? 0
      week.waiting += slot.waiting ?? 0
    }
  }
  return week
})
const picked = computed(() => days.value.flatMap(day => day.options.filter(row => chosen.value.has(row.key))))
const plan = computed(() => previewLimits(picked.value, capacity.value, demand.value ? maxExtra.value : undefined))
const summary = computed(() => {
  const count = plan.value.changes?.length
  return count ? count + ' 个时段，' + describePlan(plan.value) : ''
})
watch(() => props.days, () => { chosen.value.clear() })
watch(demand, active => {
  if (active) chosen.value = new Set(picked.value.map(row => row.key))
})

async function pickQueues() {
  action.value = 'demand'
  chosen.value = new Set(queues.value.map(row => row.key))
  await nextTick()
  extraInput.value?.focus()
}
function toggle(keys, remove) {
  for (const key of keys) {
    if (remove) chosen.value.delete(key)
    else chosen.value.add(key)
  }
}
function allSelected(day) {
  return day.options.length > 0 && day.options.every(row => chosen.value.has(row.key))
}
function status(slot) {
  if (!slot.enabled) return '停用'
  if (slot.started) return '已开始'
  if (!slot.capacity) return '暂停'
  return slot.remaining ? '余 ' + slot.remaining : '已满'
}
function review() {
  if (props.saving || !summary.value || chosen.value.size > 100) return
  const title = {
    pause: '批量暂停预约', restore: '批量恢复默认名额', change: '每场改为 ' + limit.value + ' 个名额',
    demand: '按候补每场最多加 ' + maxExtra.value + ' 位'
  }[action.value]
  const items = plan.value.changes.map(({ date, slot_id, previous }) => ({ date, slot_id, previous }))
  const options = demand.value ? { max_extra: maxExtra.value } : { capacity: capacity.value }
  emit('review', { title, desc: summary.value, items, ...options })
}
</script>

<template>
  <div class="weekly">
    <div class="intro">
      <div>
        <h3>未来七天 · 按时段调整</h3>
        <p>按北京时间，点日期可选中当天全部可调整时段。</p>
      </div>
      <button :disabled="!chosen.size || saving" @click="chosen.clear()">清空选择</button>
    </div>
    <div class="overview" aria-label="七天名额汇总" role="group">
      <div>公开余量<strong>{{ totals.available }}</strong></div>
      <div>已保留<strong>{{ totals.held }}</strong></div>
      <div>排队中<strong>{{ totals.waiting }}</strong></div>
      <button v-if="queues.length" type="button" class="queue-pick" :disabled="saving" @click="pickQueues">
        选中 {{ queues.length }} 场按需加位
      </button>
    </div>
    <div class="calendar">
      <section v-for="day in days" :key="day.date" :aria-label="day.date" :data-day="day.date">
        <button class="day" :aria-pressed="allSelected(day)" :disabled="!day.options.length || saving"
          @click="toggle(day.options.map(row => row.key), allSelected(day))">
          <strong>{{ day.label }} · {{ day.weekday }}</strong><small>{{ day.date }}</small>
        </button>
        <div class="cells">
          <button v-for="{ slot, key, date } in day.cells" :key="key" :data-shift="slot.id" class="shift"
            :class="{ paused: slot.paused, full: !slot.remaining }" :aria-pressed="chosen.has(key)"
            :aria-description="date + '，总名额 ' + slot.capacity" :disabled="saving || !editable(slot)"
            @click="toggle([key], chosen.has(key))">
            <strong>{{ slot.start_time }}</strong>
            <span>{{ status(slot) }}</span>
            <small>已约 {{ slot.used }}</small>
            <small v-if="slot.held || slot.waiting" class="wait">
              {{ [slot.held ? '保留 ' + slot.held : '', slot.waiting ? '候补 ' + slot.waiting : ''].filter(Boolean).join(' · ') }}
            </small>
          </button>
        </div>
      </section>
    </div>
    <form @submit.prevent="review">
      <div class="actions">
        <strong role="status">已选 {{ chosen.size }} 场</strong>
        <select v-model="action" :disabled="saving" aria-label="批量操作">
          <option value="change">调整每场总名额</option>
          <option value="demand">按候补人数加位</option>
          <option value="pause">暂停接单</option>
          <option value="restore">恢复默认名额</option>
        </select>
        <label v-if="action === 'change'">每场
          <input type="number" min="1" step="1" max="9999" v-model.number="limit" required :disabled="saving" /> 位
        </label>
        <label v-if="demand">每场最多加
          <input ref="extraInput" type="number" min="1" step="1" max="9999" v-model.number="maxExtra" required :disabled="saving" /> 位
        </label>
        <button class="publish" type="submit" :disabled="saving || !summary || chosen.size > 100">核对调整</button>
      </div>
      <p v-if="demand" class="hint">按排队人数加位，每场总名额最多 9999。自动跳过暂停、已开始、停用或已超额时段。</p>
      <p v-if="chosen.size > 100" role="alert">每次最多调整 100 场，请减少所选时段。</p>
      <p v-else-if="chosen.size && plan.problem" role="alert">{{ plan.problem }}</p>
      <p v-else-if="chosen.size && !summary" role="status">所选时段均无需调整。</p>
      <details v-else-if="summary" open>
        <summary><span aria-live="polite">{{ summary }}</span>{{ chosen.size > plan.changes.length ? '已跳过未变化的时段。' : '' }}</summary>
        <ul>
          <li v-for="row in plan.changes" :key="row.date + '/' + row.slot_id">
            <time>{{ row.date }} {{ row.previous.start_time }}</time>
            <b>总额 {{ row.previous.capacity || '暂停' }} → {{ row.target || '暂停' }}</b>
            <div class="forecast">
              <span>新增保留 {{ row.promoted }}</span>
              <span>仍排队 {{ row.waitingAfter }}</span>
              <span>公开余量 {{ row.after }}</span>
            </div>
          </li>
        </ul>
      </details>
    </form>
  </div>
</template>

<style scoped>
.weekly { background: #fff; border-radius: 22px; padding: clamp(14px, 2vw, 24px); display: grid; gap: 20px; grid-template-columns: minmax(0, 1fr); }
.intro, .actions, li { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.intro, li { justify-content: space-between; }
p { margin-top: 4px; color: #486053; }
button, input, select { border: 1px solid #d8e5dc; background: white; border-radius: 12px; padding: 8px 12px; min-height: 42px; }
button:enabled:hover { border-color: #41745e; }
.overview { display: flex; flex-wrap: wrap; align-items: center; padding: 14px 18px; background: #f1f5ed; border-radius: 16px; gap: 12px 0; }
.overview div { flex: 1; color: #416254; font-size: 13px; text-align: center; }
.overview div + div { border-left: 1px solid #cfdfd1; }
.overview strong { display: block; color: #173f32; font-size: 23px; font-variant-numeric: tabular-nums; }
.overview div:last-of-type strong { color: #8e5017; }
.queue-pick { border-color: #e6c392; color: #693d12; background: #ffedcb; font-weight: 650; }
.calendar { display: grid; grid-template-columns: repeat(7, minmax(0,1fr)); gap: 8px; }
.cells, section { display: grid; gap: 8px; grid-template-columns: minmax(0,1fr); align-content: start; }
.day, .shift { display: grid; place-items: center; border-color: transparent; padding: 10px 2px; font-variant-numeric: tabular-nums; }
.day { background: #eef2e9; font-size: 13px; }
.day small { font-size: 11px; }
.shift { background: #e2f2e7; color: #214c3c; }
.shift strong { font-size: 16px; }
.shift small { font-size: 12px; }
.wait { color: #6a4a16; }
[aria-pressed=true] .wait { color: #ffeabf; }
.full { background: #ffebcc; color: #68451d; }
.paused { background: #f8e2da; color: #883825; }
.shift:disabled { background: #f3f3ef; color: #4f5c53; opacity: 1; }
button[aria-pressed=true], .publish { background: #194b3a; color: white; }
button[aria-pressed=true] strong::before { content: '✓ '; }
form { padding: 16px; background: #f2f5ee; border-radius: 16px; }
.actions strong { margin-right: auto; }
.hint { font-size: 13px; margin-top: 12px; }
input { width: 86px; }
.publish { padding-inline: 22px; font-weight: 700; }
[role=alert] { color: #963922; }
details { margin-top: 12px; }
summary { cursor: pointer; line-height: 1.8; }
ul { margin: 12px 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 285px), 1fr)); gap: 10px; }
li { font-variant-numeric: tabular-nums; font-size: 13px; padding: 12px; border-radius: 12px; background: white; }
time { font-weight: 650; }
.forecast { flex: 1 0 100%; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px; padding-top: 8px; border-top: 1px solid #e5ece2; color: #416254; }
.forecast span:first-child { color: #81440c; }
.forecast span:last-child { color: #14533c; font-weight: 700; }
@container schedule (max-width: 745px) {
  .calendar { grid-template-columns: minmax(0,1fr); gap: 15px; }
  .cells { grid-template-columns: repeat(auto-fit, minmax(min(100%, 76px), 1fr)); }
  .day { display: flex; gap: 14px; padding-inline: 12px; }
  .publish { flex: 1; }
}
@container schedule (max-width: 520px) {
  .overview { padding: 12px; }
  .queue-pick, .actions .publish { flex-basis: 100%; }
  .actions label { display: flex; align-items: center; gap: 8px; }
  form { padding: 12px; }
  .forecast { font-size: 12px; }
}
</style>
