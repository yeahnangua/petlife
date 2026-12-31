<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { buildStoreDates } from '../../../src/lib/storeTime.js'
import WeeklyCapacity from '@/components/WeeklyCapacity.vue'
import { describePlan, previewLimits } from '@/utils/schedule'
import { getSchedule, updateSchedule, updateWeekLimits } from '@/api/operations'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import StatusTag from '@/components/StatusTag.vue'

const router = useRouter()
const route = useRoute()
const today = buildStoreDates(1)[0].date
const weekly = computed(() => route.query.mode === 'week')
const result = ref(null)
const days = computed(() => {
  const week = data.value?.week
  if (!week?.length) return buildStoreDates(7)
  const base = buildStoreDates(week.length, Date.parse(week[0].date + 'T00:00:00+08:00'))
  return week.map((item, index) => ({ ...base[index], ...item }))
})
const date = computed(() => /^\d{4}-\d\d-\d\d$/.test(route.query.date) ? route.query.date : today)
const store = computed(() => typeof route.query.store === 'string' ? route.query.store : '')
const data = ref(null)
const stores = ref([])
const error = ref('')
const notice = ref('')
const loading = ref(false)
const saving = ref(false)
const editor = ref('')
const limit = ref(1)
const pending = ref(null)
const selected = computed(() => stores.value.find(item => item.id === data.value?.store_id))
const count = status => data.value.appointments.filter(item => item.status === status).length
const remaining = computed(() => data.value?.slots.reduce((n, s) => n + (s.enabled && !s.started ? s.remaining : 0), 0))
const statusText = s => !s.enabled ? '已停用' : s.started ? '已开始' : s.paused ? '暂停预约' : s.remaining ? '余 ' + s.remaining : '已约满'
let requestId = 0

function change(nextDate, nextStore) {
  if (saving.value || !nextDate) return
  router.replace({ query: { ...route.query, date: nextDate, store: nextStore || undefined } })
}
function switchMode(week) {
  if (saving.value || weekly.value === week) return
  editor.value = error.value = notice.value = ''
  router.replace({ query: { ...route.query, mode: week ? 'week' : undefined } })
}
function display(day) {
  stores.value = day.stores
  data.value = day
}
async function load() {
  const ticket = ++requestId
  data.value = pending.value = null
  editor.value = notice.value = error.value = ''
  loading.value = true
  try {
    const day = await getSchedule({ date: date.value, store_id: store.value })
    if (requestId === ticket) display(day)
  } catch (err) {
    if (requestId === ticket) error.value = err.message
  } finally {
    if (requestId === ticket) loading.value = false
  }
}
watch([date, store], load, { immediate: true })
function edit(slot) {
  limit.value = slot.capacity || Math.max(slot.base, slot.used + (slot.held ?? 0))
  editor.value = slot.id
  error.value = notice.value = ''
}
function confirm(slot, capacity) {
  const title = capacity === 0 ? '暂停接收新预约' : capacity === null ? '恢复默认名额' : '调整为 ' + capacity + ' 个名额'
  const plan = previewLimits([{ date: date.value, slot }], capacity)
  if (plan.problem) {
    error.value = plan.problem
    return
  }
  if (!plan.changes.length) return
  pending.value = {
    title, desc: selected.value.name + ' · ' + date.value + ' ' + slot.start_time + '，' + describePlan(plan),
    body: { store_id: selected.value.id, date: date.value, slot_id: slot.id, capacity,
      previous: plan.changes[0].previous }
  }
}
function reviewWeek({ title, desc, ...changes }) {
  pending.value = {
    title, desc: selected.value.name + ' · ' + desc,
    body: { store_id: selected.value.id, date: date.value, ...changes }
  }
}
async function save() {
  const ticket = requestId
  const intent = pending.value
  if (!intent || saving.value) return
  saving.value = true
  pending.value = null
  error.value = notice.value = ''
  try {
    const day = await (intent.body.items ? updateWeekLimits : updateSchedule)(intent.body)
    if (ticket !== requestId) return
    display(day)
    editor.value = ''
    notice.value = intent.body.items
      ? '已更新 ' + intent.body.items.length + ' 个时段，商城可查看最新余量。'
      : intent.body.previous.start_time + ' · 已更新门店日程'
  } catch (err) {
    if (ticket === requestId) {
      const conflict = intent.body.items && err.status === 409
      error.value = (conflict ? '本批未保存。' : '') + err.message
    }
  } finally {
    saving.value = false
    if (ticket === requestId && (intent.body.items || error.value)) {
      await nextTick()
      result.value?.focus()
    }
  }
}
</script>

<template>
  <section class="schedule" :aria-busy="loading || saving">
    <header>
      <div class="mode" role="group" aria-label="日程视图">
        <button :disabled="saving" :aria-pressed="!weekly" @click="switchMode(false)">单日安排</button>
        <button :disabled="saving" :aria-pressed="weekly" @click="switchMode(true)">七天排班</button>
      </div>
      <select aria-label="查看门店" :value="selected?.id || store" :disabled="saving" @change="change(date, $event.target.value)">
        <option v-for="s in stores" :key="s.id" :value="s.id">{{ s.name }}{{ s.status !== 'active' ? '（暂停营业）' : '' }}</option>
      </select>
      <input v-if="!weekly" type="date" aria-label="查看日期" :value="date" :disabled="saving" @change="change($event.target.value, selected?.id || store)" />
      <button :disabled="loading || saving" @click="load">刷新</button>
    </header>
    <div v-if="!weekly" class="week" aria-label="未来七天">
      <button v-for="day in days" :key="day.date" :aria-pressed="date === day.date"
        :disabled="saving" @click="change(day.date, selected?.id || store)">
        <small>{{ day.weekday }}</small><b>{{ day.label }}</b>
        <small v-if="day.available != null" :title="'余 ' + day.available">余 {{ day.available > 99 ? '99+' : day.available }}</small>
      </button>
    </div>
    <p v-if="loading" role="status">正在读取门店日程…</p>
    <p v-if="notice" ref="result" tabindex="-1" class="feedback" role="status">{{ notice }}</p>
    <p v-if="error" ref="result" tabindex="-1" class="feedback" role="alert">{{ error }}
      <button v-if="data" :disabled="saving" @click="load">重新读取日程</button>
      <button v-else @click="change(days[0].date, '')">返回今日日程</button></p>
    <p v-if="data && !selected">还没有门店，<RouterLink to="/stores">前往添加</RouterLink></p>
    <WeeklyCapacity v-if="selected && weekly && data.slots.length" :days="days" :saving="saving" @review="reviewWeek" />
    <template v-else-if="selected">
      <div class="stats">
        <div><small>待服务</small><strong>{{ count('pendingService') }}</strong></div>
        <div><small>已完成</small><strong>{{ count('completed') }}</strong></div>
        <div><small>公开余量</small><strong>{{ remaining }}</strong></div>
      </div>
      <div class="panels">
        <section>
          <h3>当日预约</h3>
          <p v-if="!data.appointments.length">这一天还没有预约。</p>
          <RouterLink v-for="item in data.appointments" :key="item.id" class="visit"
            :to="{ path: '/bookings', query: { number: item.booking_no } }">
            <b>{{ item.start }}</b>
            <span><strong>{{ item.pet }}</strong><small>{{ item.service }}{{ item.duration ? ' · ' + item.duration + ' 分钟' : '' }}</small></span>
            <StatusTag :status="item.status" :label="item.status_label" />
          </RouterLink>
        </section>
        <section>
          <h3>可约名额</h3>
          <p>按北京时间，仅调整本店当日。暂停后已有预约和有效候补名额仍可使用，恢复接单后继续递补。</p>
          <p v-if="!data.slots.length"><RouterLink to="/time-slots">添加营业时段</RouterLink></p>
          <article v-for="s in data.slots" :key="s.id" :data-slot="s.id">
            <div class="line">
              <div><strong>{{ s.start_time }} – {{ s.end_time }}</strong>
                <small>已约 {{ s.used }}{{ s.held ? ' · 候补保留 ' + s.held : '' }} · {{ s.paused ? '默认 ' + s.base : '共 ' + s.capacity }} 个名额{{ s.waiting ? ' · 候补 ' + s.waiting + ' 人' : '' }}</small>
              </div>
              <span :class="{ paused: s.paused }">{{ statusText(s) }}</span>
              <button v-if="s.enabled && !s.started" :disabled="saving" @click="edit(s)">调整</button>
            </div>
            <form v-if="editor === s.id" @submit.prevent="confirm(s, limit)">
              <label>总名额 <input v-model.number="limit" type="number" :min="Math.max(1, s.used + (s.held ?? 0))" max="9999" required /></label>
              <button type="submit" class="apply" :disabled="saving || limit === s.capacity">保存名额</button>
              <button v-if="!s.paused" type="button" :disabled="saving" @click="confirm(s, 0)">暂停预约</button>
              <button v-if="s.capacity !== s.base" type="button" :disabled="saving || s.base < s.used + s.held" @click="confirm(s, null)">恢复默认（{{ s.base }}）</button>
              <small v-if="s.base < s.used + s.held">默认名额不足以容纳现有预约和保留名额。</small>
              <button type="button" :disabled="saving" @click="editor = ''">收起</button>
            </form>
          </article>
        </section>
      </div>
    </template>
    <ConfirmDialog v-if="pending" open :title="pending.title + '？'" :desc="pending.desc" :danger="pending.body.capacity === 0"
      @cancel="pending = null" @confirm="save" />
  </section>
</template>

<style scoped>
.schedule { container: schedule / inline-size; display: grid; gap: 16px; min-width: 0; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; }
header, form, .line, .visit { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
header select { flex: 1; max-width: 340px; text-overflow: ellipsis; }
.mode, .line > div { margin-right: auto; }
button, select, input { border: 1px solid #d5e0d7; border-radius: var(--desk-control); min-width: 0; min-height: 42px; padding: 7px 13px; background: white; max-width: 100%; }
button:hover { background: #e8f1e5; }
.mode { background: #e1e9df; padding: 3px; border-radius: 12px; display: flex; }
.mode button { flex: 1; background: transparent; border: 0; color: #325447; font-weight: 600; min-height: 36px; padding-inline: 16px; white-space: nowrap; }
.mode button[aria-pressed=true] { background: #fff; box-shadow: 0 2px 6px #16392914; color: #143f31; }
.feedback { padding: 12px 16px; border-radius: 12px; background: #e0eddf; color: #1b4a36; }
.feedback[role=alert] { background: #fff1e2; }
.week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: clamp(3px, .9vw, 10px); }
.week button { display: grid; gap: 4px; padding: 10px 0; font-size: clamp(12px, 3.1vw, 17px); white-space: nowrap; }
.week button[aria-pressed=true] small { color: #e3efe5; }
.week button small { color: #4c6658; font-size: clamp(10px, 2.8vw, 12px); }
.week button[aria-pressed=true], .apply, .apply:hover { background: #1a503d; color: white; }
.stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: var(--desk-border); border-radius: var(--desk-radius); background: white; padding: 14px 0; }
.stats div { display: flex; justify-content: center; align-items: center; gap: 12px; }
.stats div + div { border-left: var(--desk-border); }
.stats small { color: var(--desk-muted); font-size: 13px; }
.stats strong { font-size: 24px; line-height: 1.2; }
.panels { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.panels section { background: white; padding: clamp(14px, 2vw, 24px); border: var(--desk-border); border-radius: var(--desk-radius); min-width: 0; }
p { margin-top: 6px; color: #496153; }
article, .visit { border-top: 1px solid #e3e9df; margin-top: 16px; padding-top: 14px; }
.visit { text-decoration: none; align-items: start; }
.visit:hover { text-decoration: underline; }
.visit b { font-size: 18px; color: #20614b; }
.visit > span:first-of-type { flex: 1; min-width: 110px; }
small { display: block; font-size: 12px; }
.visit small, .line small { color: #53695d; margin-top: 4px; }
form { padding: 14px; background: #f2f6f0; border-radius: 14px; margin-top: 12px; }
input[type=number] { width: 90px; }
[role=alert], .paused { color: #973a20; }
@container schedule (max-width: 860px) { .panels { grid-template-columns: minmax(0, 1fr); } }
@container schedule (max-width: 720px) {
  .mode { flex-basis: 100%; }
  header select { max-width: none; }
}
@container schedule (max-width: 500px) {
  header:has(input) select { flex-basis: 100%; }
  header input { flex: 1; }
  .stats div { flex-direction: column; gap: 4px; }
}
@media (max-width: 600px) { .schedule { gap: 12px; } }
</style>
