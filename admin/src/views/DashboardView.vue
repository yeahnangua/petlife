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
          <IconSvg :name="icon" :size="22" />
          <span>{{ labelText }}</span><strong>{{ summary.counts[id] ?? 0 }} {{ unit }}</strong>
          <IconSvg name="arrow-right" :size="17" />
        </RouterLink>
      </nav>
      <nav class="links" aria-label="其他待办">
        <RouterLink v-for="[id, labelText, path, unit] in links" :key="id" :to="path" :data-test="'stat-' + id">
          {{ labelText }}<strong :class="{ pending: summary.counts[id] }">{{ summary.counts[id] ?? 0 }} {{ unit }}</strong>
          <IconSvg name="arrow-right" :size="14" />
        </RouterLink>
      </nav>
      <BranchDemand v-if="summary.demand?.length" :branches="summary.demand" />
      <section class="report">
        <header class="report-head">
          <h2>经营趋势</h2>
          <div class="period" role="group" aria-label="统计周期">
            <button v-for="n in [7, 30]" :key="n" :aria-pressed="period === n" :disabled="loading"
              @click="change(n, end)">{{ historical ? '' : '近 ' }}{{ n }} 天</button>
          </div>
          <button :disabled="loading || !rows.length" class="export" @click="downloadActivity(rows)">导出 CSV</button>
        </header>
        <div v-if="rows.length" class="dates">
          <button aria-label="上一个周期" :disabled="loading || start <= '1900-02-01'" @click="move(-1)"><IconSvg name="back" :size="17" /></button>
          <span>{{ start }} 至</span>
          <input type="date" :value="end" aria-label="统计截止日期" :min="'1900-02-01'" :max="today" :disabled="loading" @change="jump($event.target.value)" />
          <button aria-label="下一个周期" :disabled="loading || !historical" @click="move(1)"><IconSvg name="arrow-right" :size="17" /></button>
          <button v-if="historical" :disabled="loading" @click="jump(today)">回到今天</button>
          <small v-if="summary.previous?.length">上期 {{ summary.previous[0].day }} 至 {{ summary.previous.at(-1).day }}</small>
        </div>
        <div class="overview">
          <div class="data">
            <ActivityTrend :rows="rows" :previous="summary.previous" :latest="summary.latest" @jump="jump" />
            <p>按北京时间的创建日期统计。新增含取消记录，有效笔数和应付金额排除已取消记录。应付已扣优惠并包含配送费，实际收款需另行核对。</p>
          </div>
          <CatalogInsights :leaders="summary.leaders" :stock="summary.stock" :threshold="summary.lowStockThreshold || 10" />
        </div>
      </section>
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
.dashboard { --green: #1d563e; display: grid; grid-template-columns: minmax(0,1fr); gap: 16px; }
.live-head, .report-head, .dates, .period, .links, .links a, .catalog a { display: flex; align-items: center; gap: 10px; }
.live-head, .report-head, .dates, .links { flex-wrap: wrap; }
.live-head h2, .report-head h2 { margin-right: auto; }
.live-head span, .data p, .dates small { color: #55685e; font-size: 13px; }
.data p { margin: 12px 4px 0; line-height: 1.7; }
.skeleton, .alert { padding: 20px; background: #fff; border-radius: 16px; }
.alert { color: #9d3625; }
a { text-decoration: none; }
header button, .dates button, .alert button, .dates input { min-height: 40px; padding: 0 14px; border: 1px solid #d8e3d9; border-radius: 12px; background: white; color: var(--green); font-weight: 570; }
.tasks, .catalog { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 14px; }
.tasks a { display: grid; grid-template-columns: 24px minmax(0,1fr) auto; align-items: center; gap: 9px; border-radius: 20px; padding: 18px 21px; background: #dfeee2; color: #194b38; font-weight: 610; font-size: 15px; }
.tasks a:first-child { color: white; background: #1a4f3c; }
.tasks a:nth-child(3) { background: #e1ecee; color: #214955; }
.tasks a:last-child { color: #764813; background: #ffedc8; }
.tasks strong { grid-column: 1/3; font-size: 34px; font-weight: 710; line-height: 1.13; }
.tasks svg:last-child { grid-row: 1 / 3; grid-column: 3; }
.links { gap: 8px; }
.links a, .catalog a { background: #fff; padding: 8px 14px; gap: 7px; border-radius: 12px; min-height: 41px; }
.links strong { font-size: 15px; color: #53685a; }
.links .pending { color: #99431d; }
.report { display: grid; grid-template-columns: minmax(0,1fr); gap: 12px; margin-top: 9px; }
.period { border-radius: 14px; background: #e5ebe0; gap: 3px; padding: 3px; }
.period button { background: transparent; padding-inline: 13px; min-height: 36px; border: 0; }
.period [aria-pressed=true] { color: #fff; background: var(--green); }
.dates { gap: 5px; min-width: 0; }
.dates button { padding-inline: 10px; display: grid; place-items: center; }
.dates input { min-width: 0; padding-inline: 8px; max-width: 151px; font-weight: 500; }
.dates small { margin-left: auto; }
.overview { display: grid; grid-template-columns: minmax(0,1fr) minmax(300px, .48fr); gap: 18px; align-items: start; }
.overview :deep(.panel) { background: white; border: 1px solid #e6ebe3; border-radius: 21px; padding: 21px; box-shadow: 0 6px 20px #283e2905; }
.catalog a { padding: 14px 17px; }
.catalog strong { margin-left: auto; font-size: 17px; }
@media (hover:hover) {
  a:hover, header button:not(:disabled):hover, .dates button:not(:disabled):hover { box-shadow: inset 0 0 0 2px #739981; }
}
@media (max-width:1210px) {
  .overview { grid-template-columns: minmax(0,1fr); }
}
@media (max-width:1060px) {
  .tasks a { padding: 15px; gap: 6px; font-size: 14px; }
}
@media (max-width:700px) {
  .tasks, .catalog { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 9px; }
  .tasks a { grid-template-columns: 23px minmax(0,1fr); padding: 14px 16px; border-radius: 16px; }
  .tasks svg:last-child { grid-row: 2; grid-column: 2; justify-self: end; }
  .tasks strong { font-size: 26px; }
  .dates small { display: block; width: 100%; margin: 4px 0 0; }
  .links a { font-size: 13px; padding: 6px 10px; }
  .report { margin-top: 4px; }
  .overview :deep(.panel) { padding: 15px; border-radius: 17px; }
}
@media (max-width: 460px) {
  .dashboard { gap: 12px; }
  .report-head { gap: 6px; }
  .report-head button, .live-head button { padding-inline: 10px; font-size: 13px; }
  h2 { font-size: 18px; }
  .dates { font-size: 13px; }
  .dates button { min-height: 37px; padding-inline: 8px; }
  .dates input { min-height: 37px; padding-inline: 4px; max-width: 135px; }
  .links { gap: 6px; }
}
</style>
