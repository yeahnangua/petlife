<script setup>
import { computed, onMounted, ref } from 'vue'
import IconSvg from '@/components/IconSvg.vue'
import { getDashboard } from '@/api/operations'
import { downloadActivity } from '@/utils/activityReport'

const summary = ref(null)
const loading = ref(false)
const error = ref('')
const updated = ref('')
const period = ref(7)
const selected = ref(null)
const tasks = [
  ['orders', '待发货订单', '/orders?status=pendingShipment', 'truck'],
  ['bookings', '待服务预约', '/bookings?status=pendingService', 'calendar'],
  ['soldOut', '在售缺货商品', '/products?stock=soldOut', 'box']
]
const categories = [
  ['products', '商品', 'box'], ['services', '服务', 'service'],
  ['stores', '门店', 'location'], ['categories', '分类', 'category']
]
const rows = computed(() => summary.value?.activity || [])
const peak = computed(() => Math.max(1, ...rows.value.flatMap(day => [day.orders, day.bookings])))
const total = key => rows.value.reduce((sum, day) => sum + (day[key] ?? 0), 0)
const money = amount => '¥' + (amount ?? 0).toLocaleString('zh-CN')
const current = computed(() => rows.value.find(row => row.day === selected.value) || rows.value.at(-1))
const showDay = index => period.value === 7 || [0, 7, 14, 21, 29].includes(index)
const label = day => day.day + '，订单 ' + day.orders + '，预约 ' + day.bookings

async function refresh(days = period.value) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const data = await getDashboard(days)
    if (!data.counts || !Array.isArray(data.activity)) throw new Error('概览数据不完整，请刷新重试')
    if (days !== period.value) selected.value = null
    period.value = days
    summary.value = data
    updated.value = new Date().toLocaleTimeString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })
  } catch (err) {
    error.value = err.message || '暂时无法加载概览'
  } finally {
    loading.value = false
  }
}
onMounted(() => refresh())
</script>

<template>
  <section class="dashboard" :aria-busy="loading">
    <header>
      <h2>待处理</h2>
      <span v-if="updated">更新于 {{ updated }}</span>
      <button type="button" :disabled="loading" @click="refresh()">{{ loading ? '更新中…' : '刷新概览' }}</button>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <div v-if="summary" class="tasks">
      <RouterLink v-for="[id, labelText, path, icon] in tasks" :key="id" :to="path" :data-test="'stat-' + id">
        <IconSvg :name="icon" :size="24" />
        {{ labelText }}<strong>{{ summary.counts[id] }}</strong>
        <IconSvg name="arrow-right" :size="18" />
      </RouterLink>
    </div>
    <div v-if="summary" class="shortcuts">
      <RouterLink to="/support">待回复 {{ summary.counts.support ?? 0 }} 条 <IconSvg name="arrow-right" :size="15" /></RouterLink>
      <RouterLink to="/reviews">待审核评价 {{ summary.counts.reviews ?? 0 }} 条 <IconSvg name="arrow-right" :size="15" /></RouterLink>
      <RouterLink to="/orders?status=pendingPreparation">待备货 {{ summary.counts.preparing ?? 0 }} 单 <IconSvg name="arrow-right" :size="15" /></RouterLink>
      <RouterLink to="/orders?status=readyForPickup">待自提 {{ summary.counts.ready ?? 0 }} 单 <IconSvg name="arrow-right" :size="15" /></RouterLink>
      <RouterLink to="/orders?status=pendingReceipt">待收货 {{ summary.counts.inTransit ?? 0 }} 单 <IconSvg name="arrow-right" :size="15" /></RouterLink>
      <RouterLink to="/products?stock=low" data-test="stat-lowStock">
        低库存 {{ summary.counts.lowStock ?? 0 }} 款（剩余 1–{{ summary.lowStockThreshold || 10 }} 件）<IconSvg name="arrow-right" :size="15" />
      </RouterLink>
    </div>
    <div v-if="summary" class="overview">
      <section class="trend">
        <header>
          <h2>经营趋势</h2>
          <div class="period" role="group" aria-label="统计周期">
            <button v-for="n in [7, 30]" :key="n" :aria-pressed="period === n" :disabled="loading"
              @click="period !== n && refresh(n)">近 {{ n }} 天</button>
          </div>
          <button :disabled="loading || !rows.length" @click="downloadActivity(rows)">导出 CSV</button>
        </header>
        <div class="amounts">
          <div>订单应付<strong>{{ money(total('orderAmount')) }}</strong></div>
          <div>预约应付<strong>{{ money(total('bookingAmount')) }}</strong></div>
        </div>
        <div class="legend">
          <span>新增订单 <b>{{ total('orders') }}</b></span>
          <span>新增预约 <b>{{ total('bookings') }}</b></span>
        </div>
        <div class="chart" :class="{ monthly: period === 30 }">
          <div class="days" role="group" aria-label="按日期查看详情">
            <button v-for="(day, index) in rows" :key="day.day" :aria-label="label(day)" :title="label(day)"
              :aria-pressed="day === current" @click="selected = day.day" @focus="selected = day.day">
              <span class="bars" aria-hidden="true">
                <span v-for="key in ['orders','bookings']" :key="key"
                  :style="{ height: day[key] / peak * 100 + '%' }"></span>
              </span>
              <time :datetime="day.day">{{ showDay(index) ? day.day.slice(5).replace('-', '/') : '' }}</time>
            </button>
          </div>
        </div>
        <p class="day-detail" v-if="current" aria-live="polite">
          <strong>{{ current.day }}</strong>
          <span>订单 {{ current.orders }} 笔 · {{ money(current.orderAmount) }}</span>
          <span>预约 {{ current.bookings }} 笔 · {{ money(current.bookingAmount) }}</span>
          <span>已取消 {{ (current.cancelledOrders || 0) + (current.cancelledBookings || 0) }} 笔</span>
        </p>
        <p>按北京时间的创建日期统计。新增含已取消记录，应付金额扣除优惠、排除已取消记录，订单含运费。</p>
      </section>
      <section class="catalog">
        <h2>店铺资料</h2>
        <RouterLink v-for="[id, text, icon] in categories" :key="id" :to="'/' + id" :data-test="'stat-' + id">
          <IconSvg :name="icon" :size="18" />{{ text }}<strong>{{ summary.counts[id] }}</strong>
          <IconSvg name="arrow-right" :size="16" />
        </RouterLink>
      </section>
    </div>
  </section>
</template>

<style scoped>
.dashboard { --green: #246149; --gold: #d9983e; display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; }
header, a, .legend, .legend span, .shortcuts, .day-detail { display: flex; align-items: center; gap: 10px; }
header, .shortcuts, .day-detail, .legend { flex-wrap: wrap; }
header > span, .trend p { font-size: 12px; color: #59685d; }
header h2, .catalog strong { margin-right: auto; }
header button, .shortcuts a { padding: 9px 14px; background: #eff4ec; color: var(--green); border: 0; border-radius: 12px; }
.shortcuts { margin-top: -8px; }
.shortcuts a { font-size: 13px; background: #f7f8f4; gap: 5px; }
a { text-decoration: none; border-radius: 18px; }
a:hover, header button:hover { box-shadow: inset 0 0 0 2px #81a28e; }
.tasks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.tasks a { display: grid; grid-template-columns: 26px 1fr auto; background: #ecf4eb; padding: 20px 24px; }
.tasks a:first-child { background: #194b3a; color: #fff; }
.tasks a:last-child { background: #fff3dc; color: #6d461c; }
.tasks strong { grid-column: 1 / 3; font-size: 36px; line-height: 1.2; }
.overview { display: grid; grid-template-columns: minmax(0, 2.4fr) minmax(230px, 1fr); gap: 18px; }
.overview section { min-width: 0; border: 1px solid #e3e9e0; border-radius: 20px; padding: 22px; }
.trend header { gap: 8px; }
.trend header button { font-size: 13px; padding: 8px 10px; }
.period { display: flex; border-radius: 11px; background: #eff4ec; }
.period button[aria-pressed=true] { background: #194b3a; color: white; }
.amounts { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; margin-block: 20px 8px; font-size: 13px; }
.amounts strong { display: block; font-size: clamp(19px, 2.4vw, 28px); overflow-wrap: anywhere; }
.legend { margin-top: 12px; font-size: 13px; }
.legend span { gap: 6px; }
.legend span::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: var(--green); }
.legend span + span::before, .bars span + span { background: var(--gold); }
.chart { margin: 14px -6px 8px; padding: 6px; overflow-x: auto; }
.days { display: flex; text-align: center; font-variant-numeric: tabular-nums; }
.days button { flex: 1; min-width: 0; padding: 0; font-size: 12px; background: transparent; border: none; border-radius: 8px; }
.days button:hover, .days [aria-pressed=true] { background: #ecf4eb; }
.days button:focus-visible { z-index: 1; }
.monthly .days { min-width: 720px; }
.days time { display: block; white-space: nowrap; line-height: 28px; min-height: 28px; }
.monthly button:last-child time { float: right; }
.bars { height: 128px; border-bottom: 1px solid #dce4d9; display: flex; align-items: end; justify-content: center; gap: 8%; margin-top: 6px; background: repeating-linear-gradient(0deg, #e8eee7 0 1px, transparent 1px 33.33%); }
.bars span { background: var(--green); width: min(32%, 20px); border-radius: 6px 6px 0 0; }
.trend .day-detail { background: #f6f8f4; color: #264d3c; padding: 10px; border-radius: 10px; margin-bottom: 10px; gap: 4px 14px; }
.catalog { display: grid; gap: 8px; align-content: start; }
.catalog a { padding: 13px; background: #f6f8f4; border-radius: 12px; }
.catalog strong { margin-left: auto; margin-right: 0; font-size: 18px; }
[role=alert] { color: #a1422e; }
@media (max-width: 1080px) {
  .overview { grid-template-columns: minmax(0, 1fr); }
  .tasks a { padding: 16px; }
}
@media (max-width: 700px) {
  .tasks { grid-template-columns: 1fr; gap: 8px; }
  .tasks a { display: flex; padding: 14px 16px; border-radius: 14px; }
  .tasks strong { font-size: 24px; margin-left: auto; }
  .overview section { padding: 16px 10px; }
  .days button { font-size: 10px; }
  .catalog { grid-template-columns: 1fr 1fr; }
  .catalog h2 { grid-column: 1 / -1; }
  .catalog a { padding: 10px 6px; gap: 4px; }
}
</style>
