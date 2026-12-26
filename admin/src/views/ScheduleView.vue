<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { buildStoreDates } from '../../../src/lib/storeTime.js'
import { getSchedule, updateSchedule } from '@/api/operations'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import StatusTag from '@/components/StatusTag.vue'

const router = useRouter()
const route = useRoute()
const days = buildStoreDates(7)
const date = computed(() => /^\d{4}-\d\d-\d\d$/.test(route.query.date) ? route.query.date : days[0].date)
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
  router.replace({ query: { date: nextDate, store: nextStore || undefined } })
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
  limit.value = slot.capacity || Math.max(slot.base, slot.used)
  editor.value = slot.id
  error.value = notice.value = ''
}
function confirm(slot, capacity) {
  const title = capacity === 0 ? '暂停接收新预约' : capacity === null ? '恢复默认名额' : '调整为 ' + capacity + ' 个名额'
  const { base, used, start_time, end_time } = slot
  pending.value = {
    title, desc: selected.value.name + ' · ' + date.value + ' ' + start_time + '，保留现有 ' + used + ' 个预约。仅对该店当天此时段生效。',
    body: { store_id: selected.value.id, date: date.value, slot_id: slot.id, capacity,
      previous: { capacity: slot.capacity, base, used, start_time, end_time } }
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
    const day = await updateSchedule(intent.body)
    if (ticket !== requestId) return
    display(day)
    editor.value = ''
    notice.value = intent.body.previous.start_time + ' · 已更新门店日程'
  } catch (err) {
    if (ticket === requestId) error.value = err.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="schedule" :aria-busy="loading || saving">
    <header>
      <h2>到店安排</h2>
      <select aria-label="查看门店" :value="selected?.id || store" :disabled="saving" @change="change(date, $event.target.value)">
        <option v-for="s in stores" :key="s.id" :value="s.id">{{ s.name }}{{ s.status !== 'active' ? '（暂停营业）' : '' }}</option>
      </select>
      <input type="date" aria-label="查看日期" :value="date" :disabled="saving" @change="change($event.target.value, selected?.id || store)" />
      <button :disabled="loading || saving" @click="load">刷新</button>
    </header>
    <div class="week" aria-label="未来七天">
      <button v-for="day in days" :key="day.date" :aria-pressed="date === day.date"
        :disabled="saving" @click="change(day.date, selected?.id || store)">
        <small>{{ day.weekday }}</small><b>{{ day.label }}</b>
      </button>
    </div>
    <p v-if="loading" role="status">正在读取门店日程…</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="error" role="alert">{{ error }} <button v-if="!data" @click="change(days[0].date, '')">返回今日日程</button></p>
    <p v-if="data && !selected">还没有门店，<RouterLink to="/stores">前往添加</RouterLink></p>
    <template v-if="selected">
      <div class="stats">
        <div><small>待服务</small><strong>{{ count('pendingService') }}</strong></div>
        <div><small>已完成</small><strong>{{ count('completed') }}</strong></div>
        <div><small>剩余名额</small><strong>{{ remaining }}</strong></div>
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
          <p>按北京时间，仅调整本店当日。暂停后保留已有预约。</p>
          <p v-if="!data.slots.length"><RouterLink to="/time-slots">添加营业时段</RouterLink></p>
          <article v-for="s in data.slots" :key="s.id" :data-slot="s.id">
            <div class="line">
              <div><strong>{{ s.start_time }} – {{ s.end_time }}</strong>
                <small>已约 {{ s.used }} · {{ s.paused ? '默认 ' + s.base : '共 ' + s.capacity }} 个名额</small>
              </div>
              <span :class="{ paused: s.paused }">{{ statusText(s) }}</span>
              <button v-if="s.enabled && !s.started" :disabled="saving" @click="edit(s)">调整</button>
            </div>
            <form v-if="editor === s.id" @submit.prevent="confirm(s, limit)">
              <label>总名额 <input v-model.number="limit" type="number" :min="Math.max(1, s.used)" max="9999" required /></label>
              <button type="submit" class="apply" :disabled="saving || limit === s.capacity">保存名额</button>
              <button v-if="!s.paused" type="button" :disabled="saving" @click="confirm(s, 0)">暂停预约</button>
              <button v-if="s.capacity !== s.base" type="button" :disabled="saving" @click="confirm(s, null)">恢复默认（{{ s.base }}）</button>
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
.schedule { display: grid; gap: 18px; min-width: 0; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; }
header, form, .line, .visit { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
h2, .line > div { margin-right: auto; }
button, select, input { border: 1px solid #d5e0d7; border-radius: 12px; min-width: 0; min-height: 42px; padding: 7px 13px; background: white; max-width: 100%; }
button:hover { background: #e8f1e5; }
.week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: clamp(3px, .9vw, 10px); }
.week button { display: grid; gap: 4px; padding: 10px 0; font-size: clamp(12px, 3.1vw, 17px); white-space: nowrap; }
.week button[aria-pressed=true], .apply, .apply:hover { background: #1a503d; color: white; }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); border-radius: 18px; background: #e0eddf; padding: 16px 0; }
.stats div { text-align: center; }
.stats div + div { border-left: 1px solid #bed2c0; }
.stats strong { display: block; font-size: 26px; font-variant-numeric: tabular-nums; }
.panels { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.panels section { background: white; padding: clamp(14px, 2vw, 24px); border-radius: 20px; min-width: 0; }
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
@media (max-width: 1120px) { .panels { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 600px) {
  header > :is(h2, select) { width: 100%; }
  header input { flex: 1; }
  .schedule { gap: 12px; }
}
</style>
