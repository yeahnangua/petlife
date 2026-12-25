<script setup>
import { computed, onMounted, ref } from 'vue'
import IconSvg from '@/components/IconSvg.vue'
import { getDashboard } from '@/api/operations'

const summary = ref(null)
const loading = ref(false)
const error = ref('')
const updated = ref('')
const tasks = [
  ['orders', '待发货订单', '/orders?status=pendingShipment', 'truck'],
  ['bookings', '待服务预约', '/bookings?status=pendingService', 'calendar'],
  ['soldOut', '在售缺货商品', '/products?stock=soldOut', 'box']
]
const categories = [
  ['products', '商品', 'box'], ['services', '服务', 'service'],
  ['stores', '门店', 'location'], ['categories', '分类', 'category']
]
const peak = computed(() => Math.max(1, ...summary.value.activity.flatMap(day => [day.orders, day.bookings])))
const total = key => summary.value.activity.reduce((sum, day) => sum + day[key], 0)

async function refresh() {
  loading.value = true
  error.value = ''
  try {
    const data = await getDashboard()
    if (!data.counts || !Array.isArray(data.activity)) throw new Error('概览数据不完整，请刷新重试')
    summary.value = data
    updated.value = new Date().toLocaleTimeString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })
  } catch (err) {
    error.value = err.message || '暂时无法加载概览'
  } finally {
    loading.value = false
  }
}

onMounted(refresh)
</script>

<template>
  <section class="dashboard" :aria-busy="loading">
    <header>
      <h2>待处理</h2>
      <span v-if="updated">更新于 {{ updated }}</span>
      <button type="button" :disabled="loading" @click="refresh">{{ loading ? '更新中…' : '刷新概览' }}</button>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <div v-if="summary" class="tasks">
      <RouterLink v-for="[id, label, path, icon] in tasks" :key="id" :to="path" :data-test="'stat-' + id">
        <IconSvg :name="icon" :size="24" />
        {{ label }}<strong>{{ summary.counts[id] }}</strong>
        <IconSvg name="arrow-right" :size="18" />
      </RouterLink>
    </div>
    <div v-if="summary" class="overview">
      <section class="trend">
        <h2>近 7 天新增</h2>
        <div class="legend">
          <span>商品订单 <b>{{ total('orders') }}</b></span>
          <span>服务预约 <b>{{ total('bookings') }}</b></span>
        </div>
        <div class="days" role="list" aria-label="按北京时间统计，含已取消记录">
          <div v-for="day in summary.activity" :key="day.day" role="listitem"
            :aria-label="day.day + '，订单 ' + day.orders + '，预约 ' + day.bookings">
            <div class="bars" aria-hidden="true">
              <span v-for="key in ['orders', 'bookings']" :key="key"
                :style="{ height: day[key] / peak * 100 + '%' }"><b>{{ day[key] }}</b></span>
            </div>
            <time :datetime="day.day">{{ day.day.slice(5).replace('-', '/') }}</time>
          </div>
        </div>
        <p>按北京时间统计，包含已取消记录</p>
      </section>
      <section class="catalog">
        <h2>店铺资料</h2>
        <RouterLink v-for="[id, label, icon] in categories" :key="id" :to="'/' + id" :data-test="'stat-' + id">
          <IconSvg :name="icon" :size="18" />{{ label }}<strong>{{ summary.counts[id] }}</strong>
          <IconSvg name="arrow-right" :size="16" />
        </RouterLink>
      </section>
    </div>
  </section>
</template>

<style scoped>
.dashboard { --green: #246149; --gold: #e7aa51; display: grid; gap: 22px; }
header, a, .legend, .legend span { display: flex; align-items: center; gap: 10px; }
header { flex-wrap: wrap; }
header span, .trend p { font-size: 12px; color: #667369; }
header h2, .catalog strong { margin-right: auto; }
header button { padding: 9px 15px; background: #eff4ec; color: var(--green); border: 0; border-radius: 12px; }
a { text-decoration: none; border-radius: 18px; }
a:hover, header button:hover { box-shadow: inset 0 0 0 2px #81a28e; }
.tasks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.tasks a { display: grid; grid-template-columns: 26px 1fr auto; background: #ecf4eb; padding: 20px 24px; }
.tasks a:first-child { background: #194b3a; color: #fff; }
.tasks a:last-child { background: #fff3dc; color: #6d461c; }
.tasks strong { grid-column: 1 / 3; font-size: 36px; line-height: 1.2; }
.overview { display: grid; grid-template-columns: 2fr minmax(240px, 1fr); gap: 20px; }
.overview section { min-width: 0; border: 1px solid #e3e9e0; border-radius: 20px; padding: 22px; }
.legend { gap: 18px; margin-top: 12px; font-size: 13px; }
.legend span::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: var(--green); }
.legend span + span::before, .bars span + span { background: var(--gold); }
.days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); margin: 34px 0 18px; text-align: center; font-size: 12px; font-variant-numeric: tabular-nums; }
.bars { height: 138px; border-bottom: 1px solid #dce4d9; display: flex; align-items: end; justify-content: center; gap: 8%; margin-bottom: 6px; background: repeating-linear-gradient(0deg, #f0f3ef 0 1px, transparent 1px 33.33%); }
.bars span { position: relative; background: var(--green); width: min(32%, 20px); min-height: 2px; border-radius: 6px 6px 0 0; }
.bars b { position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%); }
.catalog { display: grid; gap: 8px; }
.catalog a { padding: 12px; background: #f6f8f4; border-radius: 12px; }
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
  .days { font-size: 10px; }
  .catalog { grid-template-columns: 1fr 1fr; }
  .catalog h2 { grid-column: 1 / -1; }
  .catalog a { padding: 10px 6px; gap: 4px; }
}
</style>
