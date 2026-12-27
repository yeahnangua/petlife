<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getReplenishment, refillCart } from '@/api/replenishment'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import Stepper from '@/components/Stepper.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { useToast } from '@/composables/useToast'
import { useCartStore } from '@/stores/cart'
import { formatCurrency } from '@/lib/pricing'
import { formatStoreTime } from '@/lib/storeTime'
import { catalogImage } from '@/lib/catalogImage'

const router = useRouter()
const cart = useCartStore()
const toast = useToast()
const rows = ref([])
const query = ref('')
const filter = ref('all')
const loading = ref(true)
const error = ref('')
const problem = ref(null)
const browse = ref(null)
let active = true
onBeforeUnmount(() => { active = false })
const busy = computed(() => loading.value || cart.submitting)
const selected = computed(() => rows.value.filter(row => row.checked))
const total = computed(() => selected.value.reduce((sum, row) => sum + row.quantity * row.price, 0))
const count = computed(() => selected.value.reduce((sum, row) => sum + row.quantity, 0))
const filters = computed(() => [
  ['all', '全部', rows.value.length],
  ['ready', '可补货', rows.value.filter(row => row.limit > 0).length],
  ['picked', '已选', selected.value.length]
])
const visible = computed(() => {
  const words = query.value.trim().toLowerCase().split(/\s+/)
  return rows.value.filter(row => {
    if (filter.value === 'picked') return row.checked
    if (filter.value === 'ready' && !row.limit) return false
    const text = (row.title + ' ' + row.spec).toLowerCase()
    return words.every(word => text.includes(word))
  })
})
const limits = computed(() => {
  const used = new Map()
  for (const row of selected.value) {
    used.set(row.product_id, (used.get(row.product_id) || 0) + row.quantity + row.extra)
  }
  return rows.value.map(row => Math.max(0, row.limit - (used.get(row.product_id) || 0)
    + (row.checked ? row.quantity + row.extra : 0)))
})

async function load() {
  loading.value = true
  error.value = ''
  filter.value = 'all'
  query.value = ''
  try {
    const result = await getReplenishment()
    rows.value = result.list.map((item, index) => {
      const extra = item.confirmation.selected ? 0 : item.confirmation.in_cart
      const limit = Math.max(0, item.remaining - extra)
      return { ...item, ...item.confirmation, index, extra, limit, checked: false,
        quantity: Math.min(item.previous_quantity, limit) }
    })
  } catch (reason) {
    rows.value = []
    error.value = reason.message || '清单加载失败'
  } finally {
    loading.value = false
  }
}

function changeFilter(value) {
  filter.value = value
  if (value === 'picked') query.value = ''
}

function inspect() {
  changeFilter('picked')
  browse.value?.scrollIntoView({ block: 'start' })
  browse.value?.focus({ preventScroll: true })
}

function toggle(row) {
  if (!row.checked) row.quantity = Math.min(row.quantity, limits.value[row.index])
  row.checked = !row.checked
}

async function add() {
  if (busy.value || error.value || !selected.value.length) return
  const items = selected.value.map(({ id, quantity, confirmation }) => ({ id, quantity, confirmation }))
  try {
    await cart.mutate(() => refillCart(items), '暂时无法加入购物车')
  } catch (reason) {
    error.value = reason.status === 409 ? reason.message : '暂未确认结果，请先查看购物车，避免重复添加。'
    await nextTick()
    problem.value?.focus()
    return
  }
  if (!active) return
  toast.success('已将 ' + count.value + ' 件商品加入购物车')
  await router.push('/cart')
}
onMounted(load)
</script>

<template>
  <div class="refill page-pad" :aria-busy="busy">
    <header class="intro">
      <div>
        <p><IconSvg name="paw" :size="17" /> 常购清单</p>
        <h2>给毛孩子补点货</h2>
        <span>从已完成的订单里，按上次的规格和数量挑选。</span>
      </div>
      <svg viewBox="0 0 232 148" class="art" fill="none" aria-hidden="true">
        <ellipse cx="119" cy="136" rx="96" ry="7" fill="#cc7333" opacity=".18" />
        <g transform="rotate(-10 100 75)" stroke="#502d20" stroke-width="3" stroke-linejoin="round">
          <path d="M49 48 166 48 185 128 35 128Z" fill="#ff7139" />
          <path d="M62 48 166 48 164 128H62Z" fill="#ff955b" />
          <path d="M80 61V35a29 29 0 0 1 58 0v26" stroke-width="6" />
          <path d="M85 75c-17 30 2 38 24 34 15-3 34 5 27-19l-8-16-12 10-17 1Z" fill="#fff4df" />
          <path d="M101 93v2m18-2v2m-12 5 4 3 3-4Z" stroke-linecap="round" />
        </g>
        <g transform="rotate(13 177 104)" stroke="#502d20" stroke-width="3">
          <ellipse cx="179" cy="126" rx="28" ry="8" fill="#84c4a4" />
          <path d="M151 88h56v38c-15 9-45 9-56 0Z" fill="#9fdac1" />
          <ellipse cx="179" cy="88" rx="28" ry="8" fill="#fff6e2" />
          <path d="M170 87h18" stroke-linecap="round" />
          <path d="M178 114q-6-9 0-10 5 0 5 6 0-5 6-3 4 3-8 12Z" fill="#fff" stroke="none"/>
        </g>
        <path d="m191 32 3-14m7 23 13-10M30 49 17 37m6 26-14-4" stroke="#de5724" stroke-width="5" stroke-linecap="round"/>
      </svg>
    </header>

    <SkeletonBlock v-if="loading" variant="card" />
    <EmptyState v-else-if="!rows.length" :title="error ? '暂时无法加载' : '还没有买过的商品'"
      :description="error || '订单完成后，商品就会出现在这里。'" :action-label="error ? '重试' : '逛逛好物'"
      @action="error ? load() : router.push('/products')" />
    <div v-else class="layout">
      <section ref="browse" tabindex="-1" class="history" aria-label="曾经购买">
        <div class="tools">
          <div class="tabs">
            <button v-for="[key, title, amount] in filters" :key="key" :aria-pressed="filter === key"
              @click="changeFilter(key)">{{ title }} <b>{{ amount }}</b></button>
          </div>
          <label v-if="filter !== 'picked'" class="lookup">
            <IconSvg name="search" :size="18" />
            <input v-model="query" type="search" placeholder="搜商品或规格" aria-label="搜商品或规格" />
          </label>
        </div>
        <EmptyState v-if="!visible.length" :title="filter === 'picked' ? '尚未选择商品' : '没有符合条件的商品'"
          action-label="查看全部" @action="query = ''; changeFilter('all')" />
        <div class="lines" :inert="busy || !!error">
          <article v-for="row in visible" :key="row.id" :class="{ chosen: row.checked }">
            <img :src="catalogImage(row.cover)" alt="" width="112" height="112" loading="lazy" />
            <div class="details">
              <div class="meta">
                <RouterLink :to="'/orders/' + row.order_id">{{ formatStoreTime(row.last_order).slice(0, 10) }} 下单</RouterLink>
                <span>买过 {{ row.times }} 次</span>
              </div>
              <h3>
                <span v-if="row.state === 'retired'">{{ row.title }}</span>
                <RouterLink v-else :to="'/product/' + row.product_id">{{ row.title }}</RouterLink>
              </h3>
              <p>{{ row.spec }} · 上次 {{ row.previous_quantity }} 件</p>
              <div class="cost" v-if="row.price !== null">
                <strong>{{ formatCurrency(row.price) }}</strong>
                <span v-if="row.price !== row.previous_price" :class="{ saving: row.price < row.previous_price }">
                  上次 {{ formatCurrency(row.previous_price) }}
                </span>
              </div>
              <p v-if="row.in_cart">购物车已有 {{ row.in_cart }} 件{{ row.extra ? '，添加后一起勾选' : '' }}</p>
            </div>
            <div class="actions">
              <RouterLink class="reminder" :to="{ path: '/care', query: { line: row.id } }">
                <IconSvg name="calendar" :size="16" />设补货提醒
              </RouterLink>
              <span v-if="row.state === 'retired'">商品已下架</span>
              <RouterLink v-else-if="row.state === 'changed'" :to="'/product/' + row.product_id">规格已变更，重新选</RouterLink>
              <RouterLink v-else-if="row.state === 'soldOut'" :to="'/product/' + row.product_id">缺货，查看到货提醒</RouterLink>
              <RouterLink v-else-if="!row.limit" to="/cart">已达库存上限，去购物车</RouterLink>
              <span v-else-if="!limits[row.index]">同款已选满</span>
              <div v-else class="pick" role="group" :aria-label="row.title + ' ' + row.spec">
                <Stepper v-if="row.checked" v-model="row.quantity" :max="limits[row.index]" />
                <button type="button" :aria-pressed="row.checked" @click="toggle(row)">
                  <IconSvg :name="row.checked ? 'check' : 'plus'" :size="16" :stroke="2.4" />
                  {{ row.checked ? '已选' : '选 ' + Math.min(row.quantity, limits[row.index]) + ' 件' }}
                  <span class="sr-only"> {{ row.title }} {{ row.spec }}</span>
                </button>
              </div>
            </div>
          </article>
        </div>
      </section>
      <aside class="basket" aria-label="本次补货">
        <div class="receipt">
          <h2><IconSvg name="cart" :size="21" />本次补货</h2>
          <p v-if="!selected.length">选择商品后可以调整数量。</p>
          <ul v-else>
            <li v-for="row in selected" :key="row.id">
              <div>{{ row.title }}<small>{{ row.spec }} × {{ row.quantity }}</small></div>
              <button :aria-label="'取消选择' + row.title + ' ' + row.spec" :disabled="busy" @click="toggle(row)">
                <IconSvg name="close" :size="17" />
              </button>
            </li>
          </ul>
          <p>相同规格会合并。优惠和运费在结算时计算。</p>
        </div>
        <div v-if="error" ref="problem" role="alert" tabindex="-1">
          {{ error }} <button @click="load">刷新清单</button> <RouterLink to="/cart">查看购物车</RouterLink>
        </div>
        <div class="checkout">
          <div class="amount" aria-live="polite">
            <span>共 {{ count }} 件</span>
            <button class="inspect" :disabled="!count" @click="inspect">已选 {{ count }} 件 <IconSvg name="arrow-down" :size="14" /></button>
            <strong>{{ formatCurrency(total) }}</strong>
          </div>
          <button class="button-primary" :disabled="!count || busy || !!error" @click="add">
            {{ cart.submitting ? '正在添加…' : '加入购物车' }}
          </button>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.refill { max-width: 1140px; margin: auto; }
.intro, .intro p, .tools, .tabs, .lookup, .meta, .cost, .actions, .pick, .pick button, .reminder,
.receipt h2, .receipt li, .amount, .inspect { display: flex; align-items: center; gap: 8px; }
.intro, .tools, .meta, .actions, .receipt li, .amount { justify-content: space-between; }
.intro { position: relative; overflow: hidden; border-radius: 26px; background: #ffe5cc; padding: 22px 5%; min-height: 158px; }
.intro p { color: #863210; font-size: 14px; font-weight: 650; }
.intro h2 { font-size: clamp(23px, 3.2vw, 36px); letter-spacing: -.035em; margin: 2px 0 4px; }
.intro span { font-size: 14px; }
.art { position: absolute; width: 220px; right: 5%; bottom: 6px; }
.layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(270px, 30%); gap: 26px; margin-top: 24px; align-items: start; }
.history { scroll-margin-top: 120px; outline: 0; min-width: 0; }
.tools { flex-wrap: wrap; margin-bottom: 15px; }
.tabs { gap: 3px; }
.tabs button { font-size: 14px; font-weight: 650; min-height: 40px; padding: 0 14px; border-radius: 22px; }
.tabs button[aria-pressed=true] { background: #362920; color: white; }
.tabs b { font-family: var(--font-display); margin-left: 2px; }
.lookup { border-radius: 24px; padding: 0 14px; height: 40px; background: #f4eee8; color: var(--color-text-soft); }
.lookup input { width: 145px; min-width: 0; border: 0; background: transparent; font: inherit; font-size: 14px; }
.lookup input::placeholder { color: #695c51; }
.lines { display: grid; gap: 12px; }
article { display: grid; grid-template-columns: 112px minmax(0,1fr); column-gap: 18px; row-gap: 10px; padding: 18px; background: #fff; border: 1px solid var(--color-border); border-radius: 22px; overflow-wrap: anywhere; }
article.chosen { border-color: #ea9363; box-shadow: inset 0 0 0 1px #ea9363; }
article img { width: 100%; height: auto; aspect-ratio: 1; object-fit: cover; border-radius: 15px; }
.meta, .details p, .cost span, .receipt p, .receipt small { font-size: 13px; color: var(--color-text-soft); }
.meta { flex-wrap: wrap; gap: 0 6px; }
.meta a:hover, h3 a:hover, .actions a:hover { text-decoration: underline; }
h3 { font-size: 18px; margin: 5px 0 2px; }
.cost { flex-wrap: wrap; gap: 2px 9px; margin-top: 3px; }
.cost strong, .amount strong { color: var(--color-coral); font: 800 22px var(--font-display); }
.cost .saving { color: var(--color-success); }
.actions { grid-column: 1 / -1; border-top: 1px dashed var(--color-border); padding-top: 10px; flex-wrap: wrap; font-size: 14px; color: var(--color-primary); font-weight: 600; }
.reminder { color: var(--color-text-soft); min-height: 38px; font-size: 13px; gap: 5px; }
.pick { margin-left: auto; }
.pick button { min-height: 40px; border-radius: 24px; background: var(--color-primary-soft); color: #822f15; padding: 0 15px; gap: 4px; }
.pick button[aria-pressed=true] { background: #2d513f; color: white; }
.pick :deep(.stepper__btn) { width: 32px; height: 32px; }
.basket { position: sticky; top: 110px; border-radius: 22px; padding: 22px; border: 1px solid var(--color-border); background: #fff; }
.receipt { display: grid; gap: 12px; border-bottom: 1px dashed var(--color-border); padding-bottom: 14px; }
.receipt h2 { font-size: 18px; }
.receipt ul { max-height: max(130px, 100dvh - 480px); overflow: auto; }
.receipt li { font-size: 15px; padding: 7px 0; overflow-wrap: anywhere; }
.receipt small { display: block; }
.receipt button { min-width: 36px; height: 36px; }
.amount { margin: 15px 0; font-size: 14px; flex-wrap: wrap; }
.checkout > button { width: 100%; }
.inspect { display: none; }
[role=alert] { color: var(--color-danger); font-size: 14px; margin: 10px 0; }
[role=alert] :is(a,button) { text-decoration: underline; font-weight: 650; min-height: 36px; margin-right: 6px; }
@media (max-width: 880px) {
  .layout { grid-template-columns: minmax(0,1fr); gap: 16px; margin-top: 16px; }
  .basket { top: auto; bottom: calc(var(--safe-bottom) + 10px); box-shadow: var(--shadow-float); padding: 10px 14px; }
  .receipt, .amount > span { display: none; }
  .checkout { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .checkout > button { width: auto; padding-inline: 18px; flex-shrink: 0; }
  .amount { margin: 0; gap: 0 12px; }
  .inspect { display: flex; font-size: 13px; gap: 3px; min-height: 28px; }
  .inspect svg { transform: rotate(180deg); }
  .lines { scroll-padding-bottom: 110px; }
  .lines :is(button, a) { scroll-margin-block: 100px; }
}
@media (max-width: 650px) {
  .art { width: 35%; right: 1%; bottom: 14%; }
  .intro { padding: 16px; min-height: 132px; border-radius: 20px; }
  .intro span { display: block; font-size: 12px; max-width: 58%; }
  .intro h2 { font-size: clamp(19px, 5.9vw, 24px); }
  .intro p { font-size: 12px; }
  .tabs button { padding: 0 10px; }
  .lookup, .lookup input { width: 100%; }
  .tools { margin-bottom: 12px; }
  article { grid-template-columns: 25% minmax(0,1fr); padding: 13px; column-gap: 12px; }
  .details p, .meta { font-size: 12px; }
  .cost strong { font-size: 19px; }
  h3 { font-size: 16px; }
  .pick { gap: 6px; }
  .pick button { padding-inline: 10px; font-size: 13px; }
}
@media (max-width: 365px) {
  .actions { gap: 2px; }
  .chosen .reminder { min-height: 32px; }
  .chosen .pick { justify-content: space-between; width: 100%; }
  .amount strong { font-size: 19px; }
  .checkout > button { padding-inline: 13px; }
}
</style>
