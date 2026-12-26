<script setup>
import { ref, watch } from 'vue'
import { getReviews } from '@/api/public'
import { formatStoreTime } from '@/lib/storeTime'

const props = defineProps({ kind: String, item: Object })
const rows = ref([])
const page = ref(0)
const more = ref(false)
const busy = ref(false)
const error = ref('')
let generation = 0

async function next() {
  if (busy.value || !more.value) return
  const request = ++generation
  busy.value = true
  error.value = ''
  try {
    const data = await getReviews(props.kind, props.item.id, page.value + 1)
    if (request !== generation) return
    rows.value.push(...data.list)
    more.value = data.more
    page.value = data.page
  } catch {
    if (request === generation) error.value = '评价加载失败'
  } finally {
    if (request === generation) busy.value = false
  }
}

watch(() => props.item, item => {
  generation++
  error.value = ''
  busy.value = false
  rows.value = []
  page.value = 0
  more.value = Boolean(item.verifiedCount)
  if (more.value) next()
}, { immediate: true })
</script>

<template>
  <section class="verified surface-card">
    <header>
      <h2>顾客评价</h2>
      <span v-if="item.verifiedCount"><b>★ {{ item.rating }}</b> · {{ item.verifiedCount }} 条已核实</span>
    </header>
    <p v-if="!rows.length && !busy && !error" class="empty">暂无公开评价，{{ kind === 'product' ? '确认收货' : '完成服务' }}后可在详情页分享体验。</p>
    <article v-for="(entry, n) in rows" :key="n">
      <div>
        <b :aria-label="entry.stars + ' 星'">{{ '★'.repeat(entry.stars) }}</b>
        <span>{{ kind === 'product' ? '已购' : '已到店' }} · {{ formatStoreTime(entry.updated_at).slice(0, 10) }}</span>
      </div>
      <p>{{ entry.content }}</p>
      <p v-if="entry.response" class="reply"><strong>商家回复</strong>　{{ entry.response }}</p>
    </article>
    <button v-if="more" type="button" :disabled="busy" @click="next">
      {{ error ? error + '，点击重试' : busy ? '正在加载…' : '查看更多评价' }}
    </button>
  </section>
</template>

<style scoped>
.verified { display: grid; gap: 14px; padding: 18px; min-width: 0; }
header, article div { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
h2 { font-size: 17px; }
span, .empty { font-size: 13px; color: var(--color-text-soft); }
b { color: var(--color-amber-text); }
article { display: grid; gap: 8px; padding-top: 14px; border-top: 1px solid var(--color-divider); }
p { font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; }
.reply { background: var(--color-surface-warm); padding: 12px; border-radius: 12px; font-size: 13px; }
button { color: var(--color-primary); font-weight: 600; min-height: 38px; }
</style>
