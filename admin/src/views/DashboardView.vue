<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import IconSvg from '@/components/IconSvg.vue'
import ActivityTrend from '@/components/ActivityTrend.vue'
import CatalogInsights from '@/components/CatalogInsights.vue'
import BranchDemand from '@/components/BranchDemand.vue'
import { getDashboard } from '@/api/operations'
import { downloadActivity } from '@/utils/activityReport'
import { dayOffset, validDay } from '../../../src/lib/care.js'

const route = useRoute()
const router = useRouter()
const summary = ref(null)
const loading = ref(false)
const error = ref('')
const updated = ref('')
const tasks = [
  ['orders', '待发货', '/orders?status=pendingShipment', 'truck', '单'],
  ['preparing', '自提待备货', '/orders?status=pendingPreparation', 'box', '单'],
  ['bookings', '待服务预约', '/bookings?status=pendingService', 'calendar', '单'],
  ['soldOut', '在售缺货', '/products?stock=soldOut', 'category', '款']
]
const links = [
  ['ready', '待自提', '/orders?status=readyForPickup', '单'],
  ['inTransit', '待收货', '/orders?status=pendingReceipt', '单'],
  ['support', '待回复', '/support', '条'],
  ['returns', '退货待处理', '/returns?filter=mine', '单'],
  ['reviews', '待审核评价', '/reviews', '条'],
  ['lowStock', '低库存', '/products?stock=low', '款']
]
const categories = [
  ['products', '商品', 'box'], ['services', '服务', 'service'],
  ['stores', '门店', 'location'], ['categories', '分类', 'category']
]
const rows = computed(() => summary.value?.activity || [])
const period = computed(() => summary.value?.period ?? 7)
const start = computed(() => rows.value[0]?.day || '')
const end = computed(() => rows.value.at(-1)?.day || '')
const today = computed(() => summary.value?.today || end.value)
const historical = computed(() => end.value < today.value)
// Match the native date field without shifting a Beijing calendar day across time zones.
const dateFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' })
function displayDay(day) {
  return validDay(day) ? dateFormat.format(new Date(day)) : '—'
}
const daysQuery = computed(() => route.query.days === '30' ? 30 : 7)
const endQuery = computed(() => validDay(route.query.end) ? route.query.end : undefined)
let sequence = 0
async function refresh() {
  const ticket = ++sequence
  const days = daysQuery.value
  loading.value = true
  error.value = ''
  try {
    const data = await getDashboard(days, endQuery.value)
    if (ticket !== sequence) return
    if (!data.counts || !Array.isArray(data.activity)) throw new Error('概览数据不完整，请刷新重试')
    summary.value = { ...data, period: days }
    updated.value = new Date().toLocaleTimeString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })
  } catch (err) {
    if (ticket === sequence) error.value = err.message || '暂时无法加载概览'
  } finally {
    if (ticket === sequence) loading.value = false
  }
}
function change(days, day) {
  const cutoff = day && day < today.value ? day : undefined
  if (daysQuery.value === days && endQuery.value === cutoff) return
  router.replace({ query: { days: days === 30 ? 30 : undefined, end: cutoff } })
}
function jump(day) { change(period.value, day) }
function move(direction) {
  if (end.value) jump(dayOffset(end.value, direction * period.value))
}
watch([daysQuery, endQuery], () => {
  if (route.name === 'dashboard') refresh()
}, { immediate: true })
onBeforeUnmount(() => ++sequence)
</script>

<template>
  <section class="dashboard" :aria-busy="loading">
    <header class="live-head">
      <h2>实时待办</h2>
      <span v-if="updated">更新于 {{ updated }}</span>
      <button type="button" :disabled="loading" @click="refresh">{{ loading ? '更新中…' : '刷新概览' }}</button>
    </header>
    <p v-if="error" class="alert" role="alert">
      {{ error }}{{ summary ? '，仍显示上次载入的结果' : '' }}
      <button v-if="endQuery" @click="change(7)">返回近 7 天</button>
    </p>
    <div v-if="loading && !summary" class="skeleton" role="status">正在读取运营数据…</div>
    <template v-if="summary">
      <nav class="tasks" aria-label="运营待办">
        <RouterLink v-for="[id, labelText, path, icon, unit] in tasks" :key="id" :to="path" :data-test="'stat-' + id">
          <span class="task-icon"><IconSvg :name="icon" :size="21" /></span>
          <span class="task-label">{{ labelText }}</span>
          <strong :class="{ pending: summary.counts[id] }">{{ summary.counts[id] ?? 0 }} <small>{{ unit }}</small></strong>
          <IconSvg name="arrow-right" :size="17" />
        </RouterLink>
      </nav>
      <nav class="links" aria-label="其他待办">
        <RouterLink v-for="[id, labelText, path, unit] in links" :key="id" :to="path" :data-test="'stat-' + id">
          {{ labelText }}<strong :class="{ pending: summary.counts[id] }">{{ summary.counts[id] ?? 0 }} {{ unit }}</strong>
          <IconSvg name="arrow-right" :size="14" />
        </RouterLink>
      </nav>
      <section class="report">
        <header class="report-head">
          <h2>经营趋势</h2>
          <div class="period" role="group" aria-label="统计周期">
            <button v-for="n in [7, 30]" :key="n" :aria-pressed="period === n" :disabled="loading"
              @click="change(n, end)">{{ historical ? '' : '近 ' }}{{ n }} 天</button>
          </div>
          <div v-if="rows.length" class="dates">
            <button aria-label="上一个周期" :disabled="loading || start <= '1900-02-01'" @click="move(-1)"><IconSvg name="back" :size="17" /></button>
            <span>{{ displayDay(start) }} 至</span>
            <input type="date" :value="end" aria-label="统计截止日期" :min="'1900-02-01'" :max="today" :disabled="loading" @change="jump($event.target.value)" />
            <button aria-label="下一个周期" :disabled="loading || !historical" @click="move(1)"><IconSvg name="arrow-right" :size="17" /></button>
          </div>
          <div v-if="summary.previous?.length || historical" class="comparison">
            <small v-if="summary.previous?.length">上期 {{ displayDay(summary.previous[0].day) }} 至 {{ displayDay(summary.previous.at(-1).day) }}</small>
            <button v-if="historical" :disabled="loading" @click="jump(today)">回到今天</button>
          </div>
          <button :disabled="loading || !rows.length" class="export" @click="downloadActivity(rows)">导出 CSV</button>
        </header>
        <div class="overview">
          <div class="data">
            <ActivityTrend :rows="rows" :previous="summary.previous" :latest="summary.latest" @jump="jump" />
            <p>按北京时间的创建日期统计。新增含取消记录，有效笔数和应付金额排除已取消记录。应付已扣优惠并包含配送费，实际收款需另行核对。</p>
          </div>
          <CatalogInsights :leaders="summary.leaders" :stock="summary.stock" :threshold="summary.lowStockThreshold || 10" />
        </div>
      </section>
      <BranchDemand v-if="summary.demand?.length" :branches="summary.demand" />
      <nav class="catalog" aria-label="店铺资料">
        <RouterLink v-for="[id, text, icon] in categories" :key="id" :to="'/' + id" :data-test="'stat-' + id">
          <IconSvg :name="icon" :size="18" />{{ text }}<strong>{{ summary.counts[id] }}</strong>
          <IconSvg name="arrow-right" :size="15" />
        </RouterLink>
      </nav>
    </template>
  </section>
</template>

<style scoped>
.dashboard { container: dashboard / inline-size; display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
.live-head, .dates, .period, .links a, .catalog a { display: flex; align-items: center; gap: 10px; }
.live-head { flex-wrap: wrap; }
.live-head h2 { margin-right: auto; }
.live-head span, .data p, .report-head small { color: var(--desk-muted); font-size: 13px; }
.data p { margin: 12px 4px 0; line-height: 1.7; }
.skeleton, .alert { padding: 20px; background: white; border-radius: var(--desk-radius); }
.alert { color: var(--desk-danger); }
a { text-decoration: none; }
header button, .dates button, .alert button, .dates input {
  min-height: 38px;
  padding: 0 14px;
  border: 1px solid #d4e0d9;
  border-radius: var(--desk-control);
  background: white;
  color: var(--desk-brand);
  font-weight: 550;
}
.tasks, .catalog, .links { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.tasks a, .links, .catalog, .overview :deep(.panel) {
  border-radius: var(--desk-radius);
  border: var(--desk-border);
  background: white;
}
.tasks a {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 14px;
  padding: 20px;
  font-size: 14px;
}
.task-icon { grid-row: 1 / 3; display: grid; place-items: center; height: 40px; border-radius: 12px; background: #e4f2e9; color: #206144; }
.tasks a:nth-child(2) .task-icon { color: #815533; background: #f8efe2; }
.tasks a:nth-child(3) .task-icon { color: #265e74; background: #e7f2f7; }
.tasks a:last-child .task-icon { color: #9a4329; background: #fff0e6; }
.task-label { color: var(--desk-muted); }
.tasks strong { grid-column: 2; font-size: 30px; line-height: 1.15; font-weight: 680; overflow-wrap: anywhere; }
.tasks strong small { font-size: 13px; font-weight: 500; color: var(--desk-muted); }
.tasks a > svg { grid-row: 1 / 3; grid-column: 3; color: var(--desk-muted); }
.tasks a:last-child .pending, .links .pending { color: #a04920; }
.links, .catalog { gap: 0; padding: 6px; }
.links { grid-template-columns: repeat(6, minmax(0, 1fr)); }
.links a, .catalog a { padding: 8px clamp(8px, 1.1vw, 18px); border-radius: 10px; min-height: 44px; gap: 6px; }
.links a { font-size: 13px; color: var(--desk-muted); }
.links strong, .catalog strong { margin-left: auto; font-size: 14px; color: var(--desk-ink); }
.catalog strong { font-size: 16px; }
.report { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; margin-top: 8px; }
.report-head { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 10px 16px; }
.comparison {
  grid-area: 3 / 1 / auto / -1; display: flex; align-items: center; gap: 10px;
  min-height: 32px; font-variant-numeric: tabular-nums;
}
.comparison button { min-height: 32px; padding: 0 4px; border: 0; background: transparent; font-size: 13px; white-space: nowrap; }
.export { grid-area: 1 / 3; }
.period { border-radius: 11px; background: #e4ece6; gap: 3px; padding: 3px; }
.period button { background: transparent; min-height: 34px; border: 0; min-width: 68px; font-variant-numeric: tabular-nums; }
.period [aria-pressed=true] { color: white; background: var(--desk-brand); }
.dates { grid-area: 2 / 1 / auto / -1; gap: 6px; min-width: 0; font-size: 13px; }
.dates button { padding-inline: 10px; display: grid; place-items: center; }
.dates input { min-width: 0; width: 140px; padding-inline: 8px; font-weight: 500; }
@container dashboard (min-width: 950px) {
  .report-head { grid-template-columns: 1fr auto auto auto; row-gap: 0; }
  .comparison { grid-area: 2 / 1; }
  .comparison small { font-size: 12px; }
  .period, .dates, .export { grid-area: 1 / auto / 3; }
}
@container dashboard (max-width: 460px) {
  .dates, .comparison { justify-content: space-between; }
}
@container dashboard (max-width: 340px) {
  .report-head { grid-template-columns: 1fr auto; }
  .export { grid-area: 1 / 2; }
  .period { grid-column: 1 / -1; }
  .period button { flex: 1; }
  .dates { grid-row: 3; }
  .comparison { grid-row: 4; }
}
.overview { display: grid; grid-template-columns: minmax(0, 1fr) minmax(306px, .5fr); gap: 16px; align-items: start; }
.overview :deep(.panel) { padding: var(--desk-padding); }
@media (hover: hover) {
  .tasks a:hover { border-color: #8ab39e; }
  .links a:hover, .catalog a:hover, header button:not(:disabled, [aria-pressed=true]):hover, .dates button:not(:disabled):hover { background: var(--desk-tint); }
}
@media (max-width: 1210px) {
  .overview { grid-template-columns: minmax(0, 1fr); }
  .tasks a { padding: 16px; gap: 4px 10px; }
  .links { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 1040px) {
  .tasks a { grid-template-columns: 32px minmax(0, 1fr); }
  .task-icon { height: 32px; border-radius: 9px; }
  .tasks a > svg { display: none; }
}
@media (max-width: 700px) {
  .dashboard { gap: 10px; }
  .tasks, .links, .catalog { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tasks { gap: 10px; }
  .tasks a { gap: 6px; padding: 12px; font-size: 13px; }
  .tasks strong { font-size: 24px; }
  .links a { gap: 4px; }
}
@media (max-width: 460px) {
  .report-head, .live-head { gap: 6px; }
  header button { padding-inline: 8px; font-size: 13px; }
  .live-head span, .report-head small { font-size: 12px; }
  .dates button { padding-inline: 6px; }
  .dates input { padding-inline: 4px; max-width: 131px; }
}
@media (max-width: 360px) {
  .tasks a { grid-template-columns: minmax(0, 1fr); }
  .task-icon, .links svg { display: none; }
  .tasks strong { grid-column: 1; }
}
</style>
