<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { getStockPlan } from '@/api/catalog'
import { downloadCsv } from '@/utils/activityReport'
import { stockCsv } from '@/utils/stockPlan'
import InventoryDialog from '@/components/InventoryDialog.vue'
import ReceiptDialog from '@/components/ReceiptDialog.vue'
import OperationPages from '@/components/OperationPages.vue'
import { catalogImage } from '../../../src/lib/catalogImage.js'

const filters = { needed: '建议补货', empty: '零库存', waiting: '有人等货', held: '暂停销售', all: '全部' }
const route = useRoute()
const router = useRouter()
const search = ref('')
const plan = ref(null)
const loading = ref(false)
const error = ref('')
const ledger = ref('')
const receipt = ref(false)
const notice = ref('')
const draft = ref(new Map())
const batch = computed(() => [...draft.value.values()])
const heading = ref(null)
let controller

const params = computed(() => {
  const { q, days, status, page } = route.query
  return {
    q: typeof q === 'string' ? q.trim().slice(0, 100) : '',
    days: ['7', '30'].includes(days) ? Number(days) : 14,
    status: typeof status === 'string' && Object.hasOwn(filters, status) ? status : 'needed',
    page: typeof page === 'string' && /^[1-9]\d{0,7}$/.test(page) ? Number(page) : 1
  }
})
async function refresh() {
  controller?.abort()
  const task = controller = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const data = await getStockPlan(params.value, task.signal)
    if (task.signal.aborted) return
    plan.value = data
  } catch (reason) {
    if (task.signal.aborted) return
    plan.value = null
    error.value = reason.message || '加载失败，请稍后重试'
  } finally {
    if (!task.signal.aborted) loading.value = false
  }
}
watch(params, value => {
  if (route.name !== 'stock-plan') return
  search.value = value.q
  refresh()
}, { immediate: true })

function filter(changes) {
  const { q, status, page, days } = { ...params.value, page: 1, ...changes }
  notice.value = ''
  router.replace({ query: {
    q: q || undefined, status: status === 'needed' ? undefined : status,
    days: days === 14 ? undefined : days, page: page === 1 ? undefined : page
  } })
  if (changes.page) {
    heading.value?.focus()
    heading.value?.scrollIntoView({ block: 'start' })
  }
}

function add(row) {
  if (draft.value.has(row.id) || row.held || draft.value.size >= 100) return
  draft.value.set(row.id, { ...row, days: plan.value.days, quantity: row.suggested || 1 })
  notice.value = ''
}
function remove(id) {
  draft.value.delete(id)
  if (!draft.value.size) receipt.value = false
}
function stale(id) {
  for (const row of draft.value.values()) if (!id || row.id === id) row.stale = true
}
function saved({ products, units }) {
  draft.value.clear()
  receipt.value = false
  notice.value = '已入库 ' + products + ' 款，共 ' + units + ' 件。可在库存流水查看记录。'
  refresh()
  heading.value?.focus()
}
const suggestions = computed(() => plan.value?.list.filter(row => row.suggested && !draft.value.has(row.id)) || [])
function exportRows() {
  downloadCsv(stockCsv(batch.value), 'PetLife-补货计划.csv')
}
function warn(event) {
  if (!draft.value.size) return
  event.preventDefault()
  event.returnValue = true
}
onBeforeRouteLeave(to => to.name === 'login' || !draft.value.size || window.confirm('离开后会丢失本次补货清单，确认离开？'))
onMounted(() => window.addEventListener('beforeunload', warn))
onBeforeUnmount(() => {
  controller?.abort()
  window.removeEventListener('beforeunload', warn)
})
</script>

<template>
  <section class="stock-plan" :aria-busy="loading">
    <header class="settings">
      <h2 ref="heading" tabindex="-1">备货建议</h2>
      <label>备货天数
        <select :value="params.days" @change="filter({ days: Number($event.target.value) })">
          <option v-for="n in [7, 14, 30]" :key="n" :value="n">{{ n }} 天</option>
        </select>
      </label>
      <button type="button" :disabled="loading" @click="refresh">刷新</button>
    </header>
    <p v-if="notice" class="catalog-notice" role="status">{{ notice }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <form class="find" role="search" @submit.prevent="filter({ q: search.trim() })">
      <input v-model="search" type="search" aria-label="搜索商品、编号或分类" maxlength="100" placeholder="搜索商品、编号或分类" />
      <button class="button-primary">搜索</button>
      <button v-if="params.q" type="button" @click="filter({ q: '' })">重置</button>
    </form>
    <p v-if="loading" role="status">正在计算补货数量…</p>
    <template v-else-if="plan">
      <section class="summary" aria-label="搜索范围内的商品统计">
        <div>
          <span>{{ params.q ? '搜索结果' : '在售目录' }} · 建议补货</span>
          <strong>{{ plan.counts.needed }} <small>款</small></strong>
        </div>
        <div><span>建议合计</span><strong>{{ plan.counts.units }} <small>件</small></strong></div>
        <details>
          <summary>如何计算建议量？</summary>
          <p>取北京时间 {{ plan.start }} 至 {{ plan.end }} 的订单件数，排除已取消订单。用日均件数乘 {{ plan.days }} 天并向上取整。</p>
          <p>目标库存取上述结果、{{ plan.floor }} 件和到货订阅人数三者中的最高值，减去现存量得到建议补货量。暂停销售的商品单列，建议仅供备货参考。</p>
        </details>
      </section>
      <nav class="tabs" aria-label="备货状态">
        <button v-for="(label,key) in filters" :key="key" :aria-pressed="params.status === key"
          @click="filter({ status: key })">{{ label }} {{ plan.counts[key === 'all' ? 'total' : key] }}</button>
      </nav>
      <div v-if="!plan.list.length" class="empty">
        <h3>{{ params.q ? '没有匹配的商品' : params.status === 'needed' ? '当前无需补货' : '这个分组暂无商品' }}</h3>
        <button v-if="params.status !== 'all' || params.q" @click="filter({ q: '', status: 'all' })">查看全部在售商品</button>
      </div>
      <template v-else>
        <div class="line-head">
          <span>共 {{ plan.pagination.total }} 款 · 近 30 天销量</span>
          <button :disabled="!suggestions.length || suggestions.length + draft.size > 100"
            @click="suggestions.forEach(add)">加入本页建议（{{ suggestions.length }}）</button>
        </div>
        <div class="records">
          <article v-for="row in plan.list" :key="row.id">
            <div class="identity">
              <img :src="catalogImage(row.cover_url)" loading="lazy" width="56" height="56" alt="" />
              <div>
                <RouterLink :to="{ path: '/products', query: { q: row.id } }">{{ row.title }}</RouterLink>
                <small>{{ row.id }} · {{ row.category }}</small>
                <small v-if="row.waiting" class="wait">{{ row.waiting }} 人订阅到货</small>
              </div>
            </div>
            <div class="balance">
              <span>{{ row.held ? '暂停销售' : '现有 ' + row.stock + ' / 目标 ' + row.target }}</span>
              <div class="meter" aria-hidden="true" :class="{ short: row.suggested, held: row.held }">
                <i :style="{width: Math.min(100, 100 * row.stock / row.target) + '%'}" />
              </div>
            </div>
            <div><small>销量</small><strong>{{ row.units }} 件</strong></div>
            <div><small>{{ row.held ? '现存' : '建议补货' }}</small>
              <strong :class="{ wait: row.suggested }">{{ row.held ? row.stock : row.suggested }} 件</strong>
            </div>
            <div class="actions">
              <button @click="ledger = row.id">流水</button>
              <button v-if="draft.has(row.id)" @click="remove(row.id)">移出</button>
              <button v-else-if="!row.held" class="button-primary" :disabled="draft.size >= 100" @click="add(row)">加入清单</button>
            </div>
          </article>
        </div>
        <OperationPages v-if="plan.pagination.totalPages > 1" :pages="plan.pagination" :disabled="loading" @change="filter({ page: $event })" />
      </template>
    </template>
    <div v-if="draft.size" class="batch">
      <span aria-live="polite">清单 {{ draft.size }} / 100 款</span>
      <button type="button" @click="exportRows">导出计划 CSV</button>
      <button type="button" class="button-primary" @click="receipt = true">核对入库</button>
    </div>
    <InventoryDialog v-if="ledger" :id="ledger" @close="ledger = ''" @changed="refresh" />
    <ReceiptDialog v-if="receipt" :lines="batch" @remove="remove" @close="receipt = false"
      @refresh="refresh" @stale="stale" @saved="saved" />
  </section>
</template>

<style scoped>
.stock-plan { display: grid; grid-template-columns: minmax(0,1fr); gap: 18px; }
.settings, .find, .tabs, .line-head, .batch, .identity, .actions, label {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
}
.settings h2 { margin-right: auto; scroll-margin-top: 136px; }
.settings h2:focus { outline: 0; }
button, select, input { border: 0; border-radius: 11px; padding: 8px 13px; min-height: 40px; }
button { font-weight: 600; background: #ebf1e9; }
button:hover:not(:disabled,.button-primary) { background: #dfebdc; }
select, input { border: 1px solid #a2b8a7; background: #fff; min-width: 0; }
input { flex: 1 1 150px; }
input::placeholder { color: #506b5b; }
.summary { display: grid; grid-template-columns: 1fr 1fr 1.3fr; gap: 22px; padding: 22px 26px; background: #1d4b3d; color: #f8fff8; border-radius: 20px; align-items: center; }
.summary div + div { border-left: 1px solid #ffffff40; padding-left: 24px; }
.summary span { color: #d7e8d8; }
.summary strong { display: block; color: #ffdf92; font-size: 32px; line-height: 1.3; font-variant-numeric: tabular-nums; }
.summary small { font-size: 14px; font-weight: 500; }
details { border-radius: 14px; background: #ffffff12; padding: 10px 14px; }
summary { cursor: pointer; }
details p { margin-top: 10px; font-size: 13px; }
.tabs { gap: 6px; }
.tabs button { background: white; border: 1px solid #d7e2d5; }
.tabs button[aria-pressed=true] { background: #e4f1dd; color: #18412b; border-color: #567a62; }
.line-head { justify-content: space-between; font-size: 13px; color: #425e50; }
.line-head button { color: #214e3a; }
.records { border-top: 1px solid #e0e8db; }
article { display: grid; grid-template-columns: minmax(190px,1.8fr) minmax(140px,1fr) .6fr .65fr 152px; gap: 14px; align-items: center; padding: 16px 0; border-bottom: 1px solid #e0e8db; overflow-wrap: anywhere; }
article:hover { background: #f9fcf6; }
.identity { flex-wrap: nowrap; gap: 12px; }
.identity a { text-decoration: none; font-size: 15px; font-weight: 670; }
.identity a:hover { text-decoration: underline; }
.identity img { border-radius: 13px; object-fit: cover; }
article small { display: block; color: #506357; font-size: 13px; }
.wait { color: #983e21; }
.balance span { font-size: 13px; }
.meter { background: #e8ede6; height: 7px; margin-top: 6px; border-radius: 6px; overflow: hidden; }
.meter i { display: block; background: #54906c; height: 100%; border-radius: inherit; }
.meter.short { background: #f7e3ce; }
.short i { background: #bf6631; }
.held i { background: #91a29b; }
.actions { justify-content: flex-end; }
.actions button { padding-inline: 10px; }
.empty { padding: 36px 14px; display: grid; justify-items: center; gap: 16px; text-align: center; border-radius: 20px; background: #f3f6f0; }
.batch { position: sticky; bottom: calc(10px + env(safe-area-inset-bottom,0px)); background: white; border-radius: 17px; border: 1px solid #dce6da; padding: 12px 16px; box-shadow: 0 8px 30px #0f351e1a; }
.batch span { margin-right: auto; font-weight: 650; }
[role=alert] { color: #923521; }
article button { scroll-margin-block: 160px; }
@media(max-width: 1150px) {
  article { grid-template-columns: 1fr 1fr auto; gap: 8px 14px; }
  .identity { grid-column: span 2; }
  .balance { grid-column: 1; grid-row: 2; }
  .actions { grid-area: 1 / 3; }
}
@media(max-width: 720px) {
  .summary { grid-template-columns: 1fr 1fr; gap: 12px; padding: 16px; }
  .summary strong { font-size: 26px; }
  .summary div + div { padding-left: 14px; }
  details { grid-column: 1 / -1; }
  .tabs button { font-size: 13px; padding-inline: 10px; }
  .batch { padding: 10px; gap: 6px; }
}
@media(max-width: 540px) {
  .settings h2 { width: 100%; }
  .identity, .actions { grid-column: 1 / -1; }
  .actions { grid-row: 3; }
  article { grid-template-columns: 1.5fr 1fr 1fr; gap: 10px; }
  .batch span { width: 100%; }
  .batch button { flex: auto; font-size: 13px; padding-inline: 6px; }
  .find input { flex-basis: 100%; }
}
</style>
