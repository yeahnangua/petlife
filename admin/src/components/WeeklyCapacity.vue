<script setup>
import { computed, ref, watch } from 'vue'
import { isSelectable, previewLimits } from '@/utils/schedule'

const props = defineProps({
  days: { type: Array, required: true },
  saving: Boolean
})
const emit = defineEmits(['review'])
const chosen = ref(new Set())
const action = ref('change')
const limit = ref(4)
const capacity = computed(() => action.value === 'pause' ? 0 : action.value === 'restore' ? null : limit.value)
const days = computed(() => props.days.map(day => {
  const cells = day.slots.map(slot => ({ key: day.date + '/' + slot.id, date: day.date, slot }))
  return { ...day, cells, options: cells.filter(row => isSelectable(row.slot)) }
}))
const picked = computed(() => days.value.flatMap(day => day.options.filter(row => chosen.value.has(row.key))))
const plan = computed(() => previewLimits(picked.value, capacity.value))
const summary = computed(() => {
  const { changes, booked, held, before, after } = plan.value
  return changes?.length ? changes.length + ' 个时段的剩余名额从 ' + before + ' 变为 ' + after + '，保留 ' + booked + ' 个已有预约' +
    (held ? '和 ' + held + ' 个候补保留名额' : '') + '。' : ''
})
watch(() => props.days, () => { chosen.value.clear() })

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
  const title = { pause: '批量暂停预约', restore: '批量恢复默认名额', change: '每场改为 ' + limit.value + ' 个名额' }[action.value]
  emit('review', { title, desc: summary.value, capacity: capacity.value, items: plan.value.changes })
}
</script>

<template>
  <div class="weekly">
    <div class="intro">
      <div>
        <h3>未来七天 · 按时段调整</h3>
        <p>按北京时间，点日期可选中当天全部可调整时段。已开始或停用的时段无法调整。</p>
      </div>
      <button :disabled="!chosen.size || saving" @click="chosen.clear()">清空选择</button>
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
            :aria-description="date + '，总名额 ' + slot.capacity" :disabled="saving || !isSelectable(slot)"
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
          <option value="pause">暂停接单</option>
          <option value="restore">恢复默认名额</option>
        </select>
        <label v-if="action === 'change'">每场
          <input type="number" min="1" step="1" max="9999" v-model.number="limit" required :disabled="saving" /> 位
        </label>
        <button class="publish" type="submit" :disabled="saving || !summary || chosen.size > 100">核对调整</button>
      </div>
      <p v-if="chosen.size > 100" role="alert">每次最多调整 100 场，请减少所选时段。</p>
      <p v-else-if="chosen.size && plan.problem" role="alert">{{ plan.problem }}</p>
      <p v-else-if="chosen.size && !summary" role="status">所选时段均无需调整。</p>
      <details v-else-if="summary" open>
        <summary>{{ summary }}{{ chosen.size > plan.changes.length ? '已跳过未变化的时段。' : '' }}</summary>
        <ul>
          <li v-for="row in plan.changes" :key="row.date + '/' + row.slot_id">
            <time>{{ row.date }} {{ row.previous.start_time }}</time>
            <span>{{ row.previous.capacity || '暂停' }} → {{ (capacity ?? row.previous.base) || '暂停' }}</span>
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
.calendar { display: grid; grid-template-columns: repeat(7, minmax(0,1fr)); gap: 8px; }
.cells, section { display: grid; gap: 8px; grid-template-columns: minmax(0,1fr); align-content: start; }
.day, .shift { display: grid; place-items: center; border-color: transparent; padding: 10px 2px; font-variant-numeric: tabular-nums; }
.day { background: #eef2e9; font-size: 13px; }
.day small { font-size: 11px; }
.shift { background: #e2f2e7; color: #214c3c; }
.shift strong { font-size: 16px; }
.shift small { font-size: 12px; }
.wait { color: #6a4a16; }
.full { background: #ffebcc; color: #68451d; }
.paused { background: #f8e2da; color: #883825; }
.shift:disabled { background: #f3f3ef; color: #4f5c53; opacity: 1; }
button[aria-pressed=true], .publish { background: #194b3a; color: white; }
button[aria-pressed=true] strong::before { content: '✓ '; }
form { padding: 16px; background: #f2f5ee; border-radius: 16px; }
.actions strong { margin-right: auto; }
input { width: 86px; }
.publish { padding-inline: 22px; font-weight: 700; }
[role=alert] { color: #963922; }
details { margin-top: 12px; }
summary { cursor: pointer; }
ul { margin: 8px 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 236px), 1fr)); gap: 4px 16px; }
li { font-variant-numeric: tabular-nums; font-size: 13px; padding-block: 6px; border-bottom: 1px solid #d6e4d7; }
@container schedule (max-width: 745px) {
  .calendar { grid-template-columns: minmax(0,1fr); gap: 15px; }
  .cells { grid-template-columns: repeat(auto-fit, minmax(min(100%, 76px), 1fr)); }
  .day { display: flex; gap: 14px; padding-inline: 12px; }
  .publish { flex: 1; }
}
</style>
