<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { catalogImage } from '../../lib/catalogImage'
import { formatStoreTime } from '../../lib/storeTime'
import { returnLabels, returnRequest } from './returns'

const props = defineProps({ staff: Boolean })
const route = useRoute()
const router = useRouter()
const entry = ref(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const action = ref('')
const note = ref('')
const quantity = ref(1)
const reason = ref('')
const restocked = ref(0)
const confirming = ref(false)
const needsReload = ref(false)
const heading = ref(null)
const review = ref(null)
const applying = computed(() => route.name === 'return-apply')
const endpoint = computed(() => applying.value ? '/items/' + encodeURIComponent(route.params.item) : '/' + encodeURIComponent(route.params.id))
const actions = {
  requested: '提交申请', approved: '同意退货', rejected: '拒绝申请',
  withdrawn: '撤回申请', sent: '登记交回', received: '确认验收'
}
const prompts = {
  requested: '补充说明', approved: '交回地址、收件方式及注意事项', rejected: '未通过的原因和建议',
  sent: '快递公司与单号，或交回的门店和时间', received: '验收结果和后续款项处理安排'
}
const steps = {
  requested: '商家正在审核申请，请先保留商品和包装。',
  approved: '请按商家说明交回商品，再登记快递单号或到店交回信息。',
  sent: '交回信息已提交，等待商家核对商品。',
  received: '退货验收已完成。如需退款，请按商家说明核对款项。',
  rejected: '请查看商家说明。有疑问可从订单联系商家。',
  withdrawn: '申请已撤回。如仍需退货，可重新选择件数和原因。'
}
const eventLabels = {
  requested: '顾客提交申请', approved: '商家同意退货', sent: '顾客登记交回',
  received: '商家完成验收', rejected: '商家拒绝申请', withdrawn: '顾客撤回申请'
}
const canAct = computed(() => applying.value ? entry.value?.available > 0 : entry.value?.actions.length > 0)
const required = computed(() => action.value !== 'requested' || reason.value === '其他')
const canReapply = computed(() => !props.staff && !applying.value && ['received', 'withdrawn', 'rejected'].includes(entry.value?.status))
let sequence = 0

function resetForm(data) {
  entry.value = data
  action.value = applying.value ? 'requested' : data.actions[0] || ''
  reason.value = ''
  quantity.value = 1
  restocked.value = 0
  note.value = ''
  confirming.value = false
  needsReload.value = false
}

async function load() {
  const ticket = ++sequence
  entry.value = null
  loading.value = true
  saving.value = false
  error.value = ''
  notice.value = ''
  try {
    const data = await returnRequest(props.staff, endpoint.value)
    if (ticket === sequence) resetForm(data)
  } catch (failure) {
    if (ticket === sequence) error.value = failure.message
  } finally {
    if (ticket === sequence) loading.value = false
  }
}
watch(endpoint, load, { immediate: true })
onBeforeUnmount(() => { sequence++ })

async function preview() {
  if (saving.value || needsReload.value) return
  if (action.value !== 'withdrawn' && required.value && !note.value.trim()) {
    error.value = '请先填写说明'
    return
  }
  error.value = ''
  confirming.value = true
  await nextTick()
  review.value?.focus()
}

async function submit() {
  if (!confirming.value || saving.value || needsReload.value) return
  const ticket = sequence
  saving.value = true
  error.value = ''
  const body = applying.value
    ? { previous: entry.value.previous, reason: reason.value, quantity: quantity.value, note: note.value }
    : { revision: entry.value.revision, action: action.value, note: action.value === 'withdrawn' ? '' : note.value,
        restocked: action.value === 'received' ? restocked.value : 0 }
  try {
    const data = await returnRequest(props.staff, endpoint.value, body)
    if (ticket !== sequence) return
    if (applying.value) {
      await router.replace({ name: 'return-detail', params: { id: data.id } })
      return
    }
    resetForm(data)
    notice.value = '进度已更新'
    await nextTick()
    heading.value?.focus()
  } catch (failure) {
    if (ticket !== sequence) return
    confirming.value = false
    needsReload.value = failure.status !== 400
    error.value = needsReload.value ? '请先刷新并核对最新进度，避免重复处理。' : failure.message
  } finally {
    if (ticket === sequence) saving.value = false
  }
}
</script>

<template>
  <section class="returns" :class="{ staff }">
    <div class="row">
      <RouterLink :to="{ path: '/returns', query: route.query }">← {{ staff ? '退货工作台' : '我的退货' }}</RouterLink>
      <button v-if="!loading && !confirming" :disabled="saving" @click="load">刷新进度</button>
    </div>
    <p v-if="loading" role="status">正在核对订单…</p>
    <template v-if="entry">
      <header ref="heading" class="card intro" tabindex="-1">
        <div class="row">
          <h2>{{ applying ? '申请退货' : '退货单 R' + entry.id }}</h2>
          <strong v-if="!applying" class="badge" :data-state="entry.status">{{ returnLabels[entry.status] }}</strong>
        </div>
        <p v-if="!applying && !staff">{{ steps[entry.status] }}</p>
        <div class="product">
          <img :src="catalogImage(entry.cover)" alt="" />
          <div>
            <h3>{{ entry.title }}</h3>
            <p>{{ entry.spec }} · 购买 {{ entry.purchased }} 件</p>
            <strong>{{ applying ? '可申请 ' + entry.available + ' 件' : entry.reason + ' · 退 ' + entry.quantity + ' 件' }}</strong>
          </div>
        </div>
        <div class="row">
          <RouterLink :to="staff ? { path: '/orders', query: { number: entry.order_no } } : '/orders/' + entry.order_id">订单 {{ entry.order_no }} ↗</RouterLink>
          <RouterLink v-if="!staff" :to="'/support/order/' + entry.order_id">联系商家</RouterLink>
        </div>
      </header>
      <p v-if="notice" role="status">{{ notice }}</p>
      <div class="workspace" :class="{ split: canAct && !applying }">
        <section v-if="!applying" class="card timeline">
          <h3>处理记录</h3>
          <ol>
            <li v-for="event in entry.events" :key="event.status">
              <div class="row"><strong>{{ eventLabels[event.status] }}</strong><small>{{ formatStoreTime(event.created_at).slice(0, 16) }}</small></div>
              <p v-if="event.note">{{ event.note }}</p>
              <p v-if="staff && event.status === 'received'">已重新入库 {{ entry.restocked }} 件</p>
            </li>
          </ol>
          <RouterLink v-if="canReapply" :to="'/returns/new/' + entry.item_id">查看可退件数与申请记录 →</RouterLink>
        </section>
        <div v-if="applying && entry.history.length" class="card">
          <h3>{{ entry.active ? '已有申请正在处理' : entry.available ? '以往申请' : '该商品已全部退回' }}</h3>
          <RouterLink v-for="row in entry.history" :key="row.id" :to="'/returns/' + row.id">
            退货单 R{{ row.id }} · {{ row.quantity }} 件 · {{ returnLabels[row.status] }} →
          </RouterLink>
        </div>
        <form v-if="canAct && !needsReload && !confirming" class="card" @submit.prevent="preview">
          <h3>{{ applying ? '退货信息' : staff ? '商家处理' : '下一步' }}</h3>
          <template v-if="applying">
            <label>退货件数<input v-model.number="quantity" type="number" inputmode="numeric" min="1" :max="entry.available" required /></label>
            <label>退货原因
              <select v-model="reason" required>
                <option disabled value="">请选择原因</option>
                <option v-for="choice in entry.reasons" :key="choice">{{ choice }}</option>
              </select>
            </label>
          </template>
          <div v-else-if="entry.actions.length > 1" class="choices" role="group" aria-label="处理方式">
            <button v-for="choice in entry.actions" :key="choice" type="button" :aria-pressed="choice === action"
              @click="action = choice; note = ''; error = ''">{{ actions[choice] }}</button>
          </div>
          <template v-if="action === 'received'">
            <label>可重新入库件数<input v-model.number="restocked" type="number" inputmode="numeric" min="0" :max="entry.quantity" required /></label>
            <p>仅将验收合格的商品加入库存。填 0 会保留现有库存。</p>
          </template>
          <label v-if="action !== 'withdrawn'">{{ prompts[action] }}{{ required ? '' : '（选填）' }}
            <textarea v-model="note" rows="3" maxlength="500" :required="required" placeholder="请勿填写密码或支付信息"></textarea>
            <small>{{ note.length }} / 500</small>
          </label>
          <p v-else>撤回后本次申请将结束。若已寄出或交回商品，请先联系商家。</p>
          <button class="solid" type="submit">核对{{ applying ? '申请' : '处理信息' }}</button>
        </form>
        <section v-if="confirming" ref="review" class="card review" tabindex="-1">
          <h3>确认{{ actions[action] }}？</h3>
          <strong>{{ entry.title }} · {{ entry.spec }} × {{ applying ? quantity : entry.quantity }}</strong>
          <p v-if="applying">{{ reason }}</p>
          <p v-if="action === 'received'">将增加 {{ restocked }} 件库存。验收提交后无法撤回。</p>
          <p v-if="action === 'withdrawn'">撤回后本次申请将结束。</p>
          <p v-else-if="note">{{ note }}</p>
          <div class="row">
            <button type="button" :disabled="saving" @click="confirming = false">返回修改</button>
            <button class="solid" type="button" :disabled="saving" @click="submit">{{ saving ? '提交中…' : actions[action] }}</button>
          </div>
        </section>
      </div>
      <p class="policy">这里记录退货和验收进度。系统不会自动退款或退回优惠券，款项请与商家另行核对。</p>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="needsReload" @click="load">重新核对进度</button>
  </section>
</template>

<style scoped src="./returns.css"></style>
<style scoped>
.intro { background: linear-gradient(120deg, var(--tint), #fff 90%); }
.intro .product { align-items: center; }
.intro img { height: 78px; width: 78px; }
.intro .product strong { font-size: 14px; color: var(--accent); }
.workspace { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
.choices { display: flex; flex-wrap: wrap; gap: 8px; }
.choices > button { flex: auto; }
label { display: grid; gap: 7px; font-size: 14px; font-weight: 600; }
label small { justify-self: end; }
.timeline ol { list-style: none; margin: 0; padding: 0; }
.timeline li { position: relative; margin-left: 5px; padding: 0 0 20px 20px; border-left: 2px solid var(--line); font-size: 14px; }
.timeline li::before { content: ''; position: absolute; left: -6px; top: 5px; width: 10px; height: 10px; border-radius: 50%; background: #988b80; }
.timeline li:last-child { border-color: transparent; padding-bottom: 0; color: var(--accent); }
.timeline li:last-child::before { background: var(--accent); box-shadow: 0 0 0 5px var(--tint); }
.timeline li p, .review p { margin-top: 6px; white-space: pre-wrap; }
.timeline .row { gap: 3px; }
.policy { font-size: 13px; }
@media (min-width: 920px) { .staff .split { grid-template-columns: 1.1fr 1fr; } }
</style>
