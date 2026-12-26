<script setup>
import { onMounted, ref } from 'vue'
import { getReviews, decideReview } from '@/api/operations'
import { formatStoreTime } from '../../../src/lib/storeTime.js'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

const states = { pending: '待审核', published: '已公开', hidden: '未公开' }
const status = ref('pending')
const data = ref({ list: [], counts: {}, page: 1, more: false })
const loading = ref(false)
const error = ref('')
const notice = ref('')
const decision = ref(null)
const drafts = ref({})

function draftKey(row) {
  return row.id + '-' + row.revision
}

async function load(target = status.value, page = data.value.page) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  notice.value = ''
  try {
    let next = await getReviews(target, page)
    if (!next.list.length && page > 1) next = await getReviews(target, Math.max(1, Math.ceil((next.counts[target] || 0) / 12)))
    for (const row of next.list) {
      drafts.value[draftKey(row)] ??= {
        reply: row.status === 'published' ? row.response : '',
        reason: row.status === 'hidden' ? row.response : '',
        hide: row.status === 'hidden'
      }
    }
    status.value = target
    data.value = next
  } catch (reason) {
    error.value = reason.message || '评价加载失败'
  } finally {
    loading.value = false
  }
}

function prepare(row) {
  const { hide, reply, reason } = drafts.value[draftKey(row)]
  decision.value = {
    row,
    body: { revision: row.revision, status: hide ? 'hidden' : 'published', response: (hide ? reason : reply).trim() }
  }
}

async function save() {
  const { row, body } = decision.value
  decision.value = null
  loading.value = true
  notice.value = ''
  error.value = ''
  try {
    await decideReview(row.id, body)
    delete drafts.value[draftKey(row)]
  } catch (reason) {
    error.value = reason.message || '保存失败，请稍后再试'
    return
  } finally {
    loading.value = false
  }
  await load()
  notice.value = body.status === 'published' ? '已公开评价' : '已设为不公开'
}
onMounted(() => load())
</script>

<template>
  <section class="feedback" :aria-busy="loading">
    <header>
      <div class="filters">
        <button v-for="(title, key) in states" :key="key" :aria-pressed="status === key"
          :disabled="loading" @click="load(key, 1)">{{ title }} <b>{{ data.counts[key] || 0 }}</b></button>
      </div>
      <button :disabled="loading" @click="load()">刷新</button>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="loading" role="status">处理中…</p>
    <div v-else-if="!data.list.length && !error" class="empty">
      <h2>暂无{{ states[status] }}评价</h2>
      <p>顾客完成订单或到店服务后可提交评价。公开前请检查内容中是否含有个人信息。</p>
    </div>
    <article v-for="row in data.list" :key="row.id" class="feedback-row">
      <div class="copy">
        <span>{{ row.kind === 'product' ? '商品' : '服务' }} · {{ formatStoreTime(row.updated_at) }}</span>
        <h2>{{ row.title }}</h2>
        <strong :aria-label="row.stars + ' 星'">{{ '★'.repeat(row.stars) }}　{{ row.stars }} / 5</strong>
        <p>{{ row.content }}</p>
      </div>
      <form @submit.prevent="prepare(row)">
        <label class="switch">
          <input v-model="drafts[draftKey(row)].hide" type="checkbox" :disabled="loading" />
          不公开，向顾客说明原因
        </label>
        <label v-if="drafts[draftKey(row)].hide">
          审核说明（仅顾客可见）
          <textarea v-model="drafts[draftKey(row)].reason" rows="3" :disabled="loading" maxlength="300" required />
        </label>
        <label v-else>
          商家回复（选填，随评价公开）
          <textarea v-model="drafts[draftKey(row)].reply" rows="3" :disabled="loading" maxlength="300" />
        </label>
        <button class="button-primary" :disabled="loading || (drafts[draftKey(row)].hide && !drafts[draftKey(row)].reason.trim())">
          {{ drafts[draftKey(row)].hide ? '设为不公开' : status === 'published' ? '保存回复' : '公开评价' }}
        </button>
      </form>
    </article>
    <footer v-if="data.more || data.page > 1">
      <button :disabled="loading || data.page === 1" @click="load(status, data.page - 1)">上一页</button>
      第 {{ data.page }} 页
      <button :disabled="loading || !data.more" @click="load(status, data.page + 1)">下一页</button>
    </footer>
    <ConfirmDialog v-if="decision" open :danger="decision.body.status === 'hidden'"
      :title="decision.body.status === 'hidden' ? '仅对顾客展示说明？' : '公开这条评价和商家回复？'"
      :desc="decision.body.response || decision.row.content" confirm-label="确认保存"
      @cancel="decision = null" @confirm="save" />
  </section>
</template>

<style scoped>
.feedback { display: grid; gap: 18px; grid-template-columns: minmax(0,1fr); }
header, footer, .filters { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; justify-content: space-between; }
button { border: none; padding: 8px 14px; font-weight: 600; border-radius: 12px; min-height: 40px; background: #eff3ed; }
[aria-pressed=true] { background: #194b3a; color: white; }
.empty { padding: 46px 18px; text-align: center; background: #f4f6f0; border-radius: 22px; }
.empty p { margin-top: 10px; color: #54675d; }
article { display: grid; grid-template-columns: minmax(0,1fr) minmax(284px,.78fr); gap: 24px; padding: 22px; border: 1px solid #dfe7de; border-radius: 20px; }
.copy { overflow-wrap: anywhere; }
.copy span { font-size: 13px; color: #54675d; }
.copy strong { color: #815213; }
h2 { margin: 6px 0; }
.copy p { white-space: pre-wrap; font-size: 16px; margin-top: 14px; }
form { display: grid; gap: 12px; align-content: start; }
.switch { display: flex; gap: 6px; align-items: center; }
input { accent-color: #194b3a; width: 18px; height: 18px; }
textarea { width: 100%; padding: 10px; margin-top: 6px; border-radius: 12px; border: 1px solid #92a899; resize: vertical; }
[role=alert] { color: #953521; }
@media (max-width: 740px) {
  article { grid-template-columns: minmax(0,1fr); padding: 14px; }
  .filters button { padding: 8px; font-size: 13px; }
}
</style>
