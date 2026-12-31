<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { formatStoreTime } from '../../lib/storeTime'
import { catalogImage } from '../../lib/catalogImage'
import { filters, returnLabels, returnQuery, returnRequest } from './returns'

const props = defineProps({ staff: Boolean })
const route = useRoute()
const router = useRouter()
const query = computed(() => returnQuery(route.query, props.staff))
const search = ref('')
const result = ref(null)
const error = ref('')
const loading = ref(false)
let sequence = 0

function change(filter, page = 1, text = search.value) {
  router.replace({ path: '/returns', query: { filter, page: page > 1 ? page : undefined, q: text.trim() || undefined } })
}

async function load() {
  const ticket = ++sequence
  loading.value = true
  error.value = ''
  search.value = query.value.q
  try {
    const data = await returnRequest(props.staff, '?' + new URLSearchParams(query.value))
    if (ticket === sequence) result.value = data
  } catch (failure) {
    if (ticket === sequence) error.value = failure.message
  } finally {
    if (ticket === sequence) loading.value = false
  }
}
watch(query, load, { immediate: true })
</script>

<template>
  <section class="returns" :class="{ staff }">
    <header class="row">
      <div>
        <h2>{{ staff ? '退货工作台' : '我的退货' }}</h2>
        <p>{{ staff ? '审核申请，核对退回商品并记录入库数量。' : '从已完成的订单申请退货，在这里查看处理进度。' }}</p>
      </div>
      <button :disabled="loading" @click="load">刷新</button>
    </header>
    <form class="search" role="search" @submit.prevent="change(query.filter)">
      <input v-model="search" type="search" maxlength="80" aria-label="搜索订单号或商品名" placeholder="订单号或商品名" />
      <button class="solid">查询</button>
      <button v-if="query.q" type="button" @click="change(query.filter, 1, '')">清除</button>
    </form>
    <nav aria-label="退货进度筛选">
      <button v-for="(label, key) in filters" :key="key" :aria-pressed="query.filter === key" @click="change(key)">
        {{ label }} <strong>{{ result?.counts[key] ?? '–' }}</strong>
      </button>
    </nav>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="loading" role="status">正在查询退货记录…</p>
    <div v-else-if="!result?.list.length" class="card empty">
      <svg aria-hidden="true" viewBox="0 0 64 64" width="72" height="72" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
        <path d="M8 23 32 11l24 12v25L32 60 8 48Z" fill="var(--tint)" />
        <path d="m8 23 24 12 24-12M32 35v25M20 17l24 12v9M19 3 9 8l10 5M9 8h23" />
      </svg>
      <h3>{{ query.q ? '没有匹配的退货记录' : query.filter === 'mine' ? '暂时没有需要你处理的退货' : '暂无退货记录' }}</h3>
      <button v-if="query.q || query.filter !== 'all'" @click="change('all', 1, '')">查看全部退货</button>
      <RouterLink v-else-if="!staff" class="solid" to="/orders">查看我的订单</RouterLink>
    </div>
    <template v-else>
      <RouterLink v-for="ticket in result.list" :key="ticket.id" class="card ticket"
        :to="{ name: 'return-detail', params: { id: ticket.id }, query: route.query }">
        <div class="row"><span>退货单 R{{ ticket.id }}</span><strong class="badge" :data-state="ticket.status">{{ returnLabels[ticket.status] }}</strong></div>
        <div class="product">
          <img :src="catalogImage(ticket.cover)" alt="" loading="lazy" />
          <div><h3>{{ ticket.title }}</h3><p>{{ ticket.spec }} · 退 {{ ticket.quantity }} 件</p></div>
          <span aria-hidden="true">→</span>
        </div>
        <div class="row"><small>订单 {{ ticket.order_no }}</small><small>{{ formatStoreTime(ticket.updated_at).slice(0, 16) }}</small></div>
      </RouterLink>
      <footer v-if="result.pages > 1" class="row">
        <button :disabled="result.page <= 1" @click="change(query.filter, result.page - 1, query.q)">上一页</button>
        <span>{{ result.page }} / {{ result.pages }}</span>
        <button :disabled="result.page >= result.pages" @click="change(query.filter, result.page + 1, query.q)">下一页</button>
      </footer>
    </template>
  </section>
</template>

<style scoped src="./returns.css"></style>
<style scoped>
.search { display: flex; gap: 8px; }
.search input { min-width: 0; flex: 1; }
nav { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
nav strong { font-variant-numeric: tabular-nums; }
.ticket { color: inherit; text-decoration: none; }
.ticket:hover { border-color: var(--accent); }
.ticket .row { font-size: 14px; }
.empty { justify-items: center; text-align: center; padding: 42px 12px; }
.empty svg { color: var(--accent); }
@media (max-width: 550px) { nav { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
