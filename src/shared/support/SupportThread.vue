<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { formatStoreTime } from '../../lib/storeTime'
import { inboxFilters, inboxLink, states, supportRequest } from './support'

const props = defineProps({ staff: Boolean, params: Object, filters: Object })
const source = computed(() => '/' + props.params.kind + '/' + encodeURIComponent(props.params.id))
const booking = computed(() => props.params.kind === 'booking')
const topics = computed(() => booking.value ? ['预约安排', '服务反馈', '其他'] : ['配送问题', '商品问题', '退换咨询', '其他'])
const inbox = computed(() => inboxLink(inboxFilters(props.staff, props.filters)))
const data = ref(null)
const topic = ref('')
const draft = ref('')
const busy = ref(false)
const error = ref('')
const notice = ref('')
const stale = ref(false)
const history = ref(null)
const origin = computed(() => {
  const path = booking.value ? '/bookings' : '/orders'
  return props.staff ? { path, query: { number: data.value.number } } : path + '/' + encodeURIComponent(props.params.id)
})
let requestId = 0

async function scrollLatest() {
  await nextTick()
  const feed = history.value
  if (feed) feed.scrollTop = feed.scrollHeight
}

async function load(older = false) {
  const seq = ++requestId
  error.value = notice.value = ''
  busy.value = true
  try {
    const result = await supportRequest(props.staff, source.value +
      (older ? '?before=' + data.value.messages[0].seq : ''))
    if (seq !== requestId) return
    if (older) {
      const height = history.value.scrollHeight
      data.value.messages.unshift(...result.messages)
      data.value.more = result.more
      await nextTick()
      if (history.value) history.value.scrollTop += history.value.scrollHeight - height
    } else {
      data.value = result
      stale.value = false
      await scrollLatest()
    }
  } catch (err) {
    if (seq === requestId) error.value = err.message
  } finally {
    if (seq === requestId) busy.value = false
  }
}

watch(source, () => {
  draft.value = ''
  topic.value = topics.value[0]
  data.value = null
  load()
}, { immediate: true })

async function submit(close = false) {
  if (busy.value || stale.value || !data.value) return
  const seq = ++requestId
  const action = close ? 'close' : data.value.status === 'closed' ? 'reopen' : 'message'
  busy.value = true
  error.value = notice.value = ''
  try {
    const result = await supportRequest(props.staff, source.value, {
      revision: data.value.revision, topic: topic.value, action, content: close ? '' : draft.value.trim()
    })
    if (seq !== requestId) return
    data.value = result
    draft.value = ''
    notice.value = close ? '咨询已解决，仍可继续留言' : props.staff ? '已回复顾客' : '留言已发送给商家'
    await scrollLatest()
  } catch (err) {
    if (seq !== requestId) return
    stale.value = err.status === 409
    error.value = err.message
  } finally {
    if (seq === requestId) busy.value = false
  }
}
</script>

<template>
  <section class="support" :class="{ staff }">
    <header>
      <RouterLink class="back" :to="inbox">‹ 咨询列表</RouterLink>
      <button type="button" :disabled="busy" @click="load()">刷新会话</button>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!data && busy" role="status">正在加载会话…</p>
    <template v-if="data">
      <section class="thread">
        <header>
          <h2>{{ data.topic || (booking ? '预约咨询' : '订单售后') }}</h2>
          <strong v-if="data.revision" :data-state="data.status">{{ states[data.status] }}</strong>
        </header>
        <RouterLink class="source" :to="origin">
          <span>{{ booking ? '预约' : '订单' }} {{ data.number }}</span>
          <b>{{ data.status_label }} ›</b>
        </RouterLink>
      </section>
      <section v-if="data.messages.length" ref="history" tabindex="0" class="history" aria-label="会话记录">
        <button v-if="data.more" type="button" :disabled="busy" @click="load(true)">查看更早记录</button>
        <article v-for="item in data.messages" :key="item.seq" :class="{ mine: (item.author === 'staff') === staff }">
          <p>{{ item.author === 'staff' ? '商家' : '顾客' }} · {{ formatStoreTime(item.created_at).slice(0, 16) }}</p>
          <p v-if="item.action === 'close'">顾客已标记解决</p>
          <p v-if="item.action === 'reopen'">顾客重新发起咨询</p>
          <div v-if="item.content">{{ item.content }}</div>
        </article>
      </section>
      <form v-if="!staff || data.status !== 'closed'" @submit.prevent="submit()">
        <label v-if="!data.revision">咨询类型
          <select v-model="topic" :disabled="busy">
            <option v-for="option in topics" :key="option">{{ option }}</option>
          </select>
        </label>
        <label>{{ staff ? '回复顾客' : '给商家留言' }}
          <textarea v-model="draft" :disabled="busy" rows="4" required maxlength="500"
            :placeholder="staff ? '说明处理方式或需要补充的信息' : '请描述遇到的问题和希望如何处理'"></textarea>
        </label>
        <p>仅顾客和商家可见。请勿发送密码、验证码或支付信息。{{ draft.length }} / 500</p>
        <footer>
          <button v-if="!staff && data.revision && data.status !== 'closed'" type="button"
            :disabled="busy || stale || !!draft.trim()" @click="submit(true)">标记已解决</button>
          <button class="primary" :disabled="busy || stale || !draft.trim()">
            {{ data.status === 'closed' ? '重新咨询' : staff ? '发送回复' : '发送留言' }}
          </button>
        </footer>
      </form>
      <p v-else>顾客已确认解决。顾客再次留言后可以继续回复。</p>
      <p v-if="!staff">留言后可在「我的 → 售后与咨询」查看回复。提交咨询不会自动取消订单、改期或退款。</p>
    </template>
  </section>
</template>

<style scoped src="./support.css"></style>
<style scoped>
.support { max-width: 820px; margin: 0 auto; }
.back { padding: 10px 0; font-weight: 650; }
.source { display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; margin-top: 10px; font-size: 14px; }
.history {
  background: var(--tint); border-radius: 18px; padding: 16px;
  max-height: 45dvh; overflow-y: auto; overflow-anchor: none;
}
.history button { display: block; margin: 0 auto 12px; text-decoration: underline; }
article { display: grid; justify-items: start; gap: 4px; }
article + article { margin-top: 14px; }
article div { max-width: 90%; white-space: pre-wrap; background: white; padding: 10px 14px; border-radius: 4px 16px 16px; }
.mine { justify-items: end; }
.mine div { background: var(--ink); color: white; border-radius: 16px 4px 16px 16px; }
form, label { display: grid; gap: 8px; }
label { font-weight: 650; font-size: 14px; }
textarea { resize: vertical; width: 100%; font-weight: 400; }
.primary { margin-left: auto; }
</style>
