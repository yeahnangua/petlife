<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { formatStoreTime } from '../../lib/storeTime'
import { inboxFilters, inboxLink, states, supportRequest } from './support'

const props = defineProps({ staff: Boolean, filters: { type: Object, required: true } })
const router = useRouter()
const active = computed(() => inboxFilters(props.staff, props.filters))
const search = ref('')
const data = ref(null)
const error = ref('')
const loading = ref(false)
let current = 0

function filter(status = active.value.status, page = 1) {
  const link = inboxLink({ status, page, q: search.value.trim() })
  router.replace(link)
}

async function load() {
  const sequence = ++current
  error.value = ''
  loading.value = true
  search.value = active.value.q
  try {
    const result = await supportRequest(props.staff, '?' + new URLSearchParams(active.value))
    if (sequence === current) data.value = result
  } catch (err) {
    if (sequence === current) error.value = err.message
  } finally {
    if (sequence === current) loading.value = false
  }
}
watch(active, load, { immediate: true })
</script>

<template>
  <section class="support" :class="{ staff }">
    <header>
      <div>
        <h2>{{ staff ? '售后工作台' : '我的咨询' }}</h2>
        <RouterLink to="/returns">{{ staff ? '处理商品退货' : '查看退货进度' }} →</RouterLink>
        <p>{{ staff ? '按单号查找会话，打开后查看顾客留言。' : '从订单或预约详情联系商家。留言仅你和商家可见。' }}</p>
      </div>
      <button :disabled="loading" @click="load">刷新</button>
    </header>
    <form class="search" role="search" @submit.prevent="filter()">
      <input v-model="search" type="search" aria-label="搜索订单号或预约号" placeholder="输入订单号或预约号" maxlength="80" />
      <button type="submit" class="primary">查询</button>
      <button v-if="active.q" type="button" @click="search = ''; filter()">清除</button>
    </form>
    <div class="filters" role="group" aria-label="处理状态">
      <button v-for="(label, key) in states" :key="key" :aria-pressed="active.status === key"
        @click="filter(key)">{{ label }} <b>{{ data?.counts[key] ?? '–' }}</b></button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="loading" role="status">正在查询…</p>
    <section v-else-if="!data?.list.length" class="empty">
      <h3>{{ active.q ? '没有匹配的会话' : active.status === 'all' ? '暂无咨询记录' : '当前没有符合条件的会话' }}</h3>
      <RouterLink v-if="!staff && !active.q" class="primary" to="/orders">查看订单与预约</RouterLink>
      <button v-if="active.status !== 'all' || active.q" @click="search = ''; filter('all')">查看全部</button>
    </section>
    <template v-else>
      <RouterLink v-for="row in data.list" :key="row.kind + row.source" class="thread"
        :to="{ name: 'support-thread', params: { kind: row.kind, id: row.source }, query: inboxLink(active).query }">
        <div>
          <h3>{{ row.topic }} · {{ row.kind === 'booking' ? '预约' : '订单' }}</h3>
          <p>{{ row.number }}</p>
        </div>
        <div class="stamp">
          <strong :data-state="row.status">{{ states[row.status] }}</strong>
          <p>{{ formatStoreTime(row.updated_at).slice(0, 16) }}</p>
        </div>
      </RouterLink>
      <footer v-if="data.pages > 1">
        <button :disabled="data.page <= 1" @click="filter(active.status, data.page - 1)">上一页</button>
        <span>{{ data.page }} / {{ data.pages }}</span>
        <button :disabled="data.page >= data.pages" @click="filter(active.status, data.page + 1)">下一页</button>
      </footer>
    </template>
  </section>
</template>

<style scoped src="./support.css"></style>
<style scoped>
.search { display: flex; gap: 8px; }
input { flex: 1; min-width: 0; }
.filters { display: flex; flex-wrap: wrap; gap: 6px; }
.filters button { font-size: 13px; }
.filters b { font-variant-numeric: tabular-nums; }
.thread { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.thread:hover { border-color: var(--ink); }
.thread p { font-variant-numeric: tabular-nums; }
.stamp { text-align: right; flex-shrink: 0; }
.stamp p { font-size: 12px; }
.empty { text-align: center; padding: 40px 8px; }
.empty h3 { margin-bottom: 18px; }
@media(max-width: 420px) {
  .filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .thread { align-items: start; flex-direction: column; }
  .stamp { display: flex; width: 100%; justify-content: space-between; align-items: center; flex-wrap: wrap; }
}
</style>
