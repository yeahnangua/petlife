<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getPriceTarget, setPriceTarget } from '@/api/inbox'
import { getPriceHistory } from '@/api/public'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { formatStoreTime } from '@/lib/storeTime'
import BottomSheet from './BottomSheet.vue'
import IconSvg from './IconSvg.vue'

const props = defineProps({ product: { type: Object, required: true } })
const emit = defineEmits(['refresh'])
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const open = ref(false)
const busy = ref(false)
const error = ref('')
const history = ref(null)
const target = ref(null)
const field = ref('')
const amount = computed(() => history.value?.amount ?? 0)
const prices = computed(() => history.value?.list.map(row => row.amount).reverse() || [])
const low = computed(() => Math.min(...prices.value))
const high = computed(() => Math.max(...prices.value))
const points = computed(() => prices.value.map((price, i, all) => ({
  x: 8 + 304 * i / (all.length - 1 || 1),
  y: 72 - 60 * (price - low.value) / (high.value - low.value || 1)
})))
const path = computed(() => points.value.map(({ x, y }, i) => (i ? 'L' : 'M') + x + ' ' + y).join(' '))
const choices = computed(() => [...new Set([.95, .9, .8].map(n => Math.floor(n * amount.value)))].filter(Boolean))
const valid = computed(() => /^\d+$/.test(field.value) && +field.value >= 1 && +field.value < amount.value)
let version = 0

async function load() {
  const run = ++version
  busy.value = true
  error.value = ''
  history.value = null
  const id = props.product.id
  try {
    const [data, watch] = await Promise.all([
      getPriceHistory(id), auth.isAuthenticated ? getPriceTarget(id) : null
    ])
    if (run !== version) return
    history.value = data
    if (props.product.memberPrice !== data.amount) emit('refresh', data.amount)
    target.value = watch?.target ?? null
    field.value = String(target.value ?? choices.value[1] ?? choices.value[0] ?? '')
  } catch (e) {
    if (run === version) error.value = e.message
  } finally {
    if (run === version) busy.value = false
  }
}

function show() {
  open.value = true
  load()
}

async function save(next) {
  if (busy.value || (next !== null && !valid.value)) return
  const run = ++version
  busy.value = true
  error.value = ''
  try {
    const result = await setPriceTarget(props.product.id, next)
    if (run !== version) return
    target.value = result.target
    toast.success(next ? '已设置降价提醒，可在消息中心管理' : '已取消降价提醒')
    open.value = false
  } catch (e) {
    if (run === version) error.value = e.message
  } finally {
    if (run === version) busy.value = false
  }
}

watch([() => props.product.id, () => auth.user?.id], () => {
  version++
  target.value = null
  open.value = false
  if (route.query.watch === 'price' && route.params.id === props.product.id) show()
}, { immediate: true })
onBeforeUnmount(() => version++)
</script>

<template>
  <button class="trigger" type="button" :disabled="busy && !!history" @click="show">
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
      stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M2 4l6 7 3-4 7 8m-6 0h6V9"/></svg>
    {{ target ? '降到 ¥' + target + ' 提醒' : '价格记录与降价提醒' }}
  </button>
  <BottomSheet :open="open" title="价格记录与降价提醒" @close="open = false">
    <div class="panel">
      <p v-if="busy && !history" role="status">正在读取最新会员价…</p>
      <template v-if="history">
        <div class="summary">
          <p>{{ product.title }}</p>
          <div class="numbers">
            <span>当前会员价<b>¥{{ amount }}</b></span>
            <span>记录内最低<b>¥{{ low }}</b></span>
            <span>记录内最高<b>¥{{ high }}</b></span>
          </div>
          <template v-if="prices.length > 1">
            <svg class="plot" viewBox="0 0 320 88" aria-hidden="true">
              <path d="M8 12H312M8 42H312M8 72H312" fill="none" stroke="#eed6c7" stroke-dasharray="3 4" />
              <path :d="path + ' V86 H8Z'" fill="#f7803921" />
              <path :d="path" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linejoin="round" />
              <circle v-for="({ x,y }, i) in points" :key="i" :cx="x" :cy="y" r="3.5" stroke="white" fill="currentColor" />
            </svg>
            <small>最近 {{ prices.length }} 次记录，按先后排列 · 不含券和运费</small>
          </template>
          <small v-else>从 {{ formatStoreTime(history.list[0].observed_at).slice(0,10) }} 开始记录，暂无调价。</small>
        </div>
        <form v-if="auth.isAuthenticated" @submit.prevent="save(+field)">
          <template v-if="amount > 1">
            <label>目标会员价（元）
              <input v-model.trim="field" inputmode="numeric" autocomplete="off" maxlength="16" :disabled="busy" />
            </label>
            <div class="choices">
              <button v-for="n in choices" type="button" :key="n" :aria-pressed="+field === n" :disabled="busy"
                @click="field = String(n)">¥{{ n }}</button>
            </div>
            <p v-if="!valid" class="warning">请输入 1 至 {{ amount - 1 }} 之间的整数。</p>
            <p v-else>会员价降到 ¥{{ +field }} 或更低且有货时，发一次站内提醒。库存以购买时为准。</p>
            <button class="button-primary" type="submit" :disabled="busy || !valid || target === +field">
              <IconSvg name="bell" :size="18" />{{ target ? '更新提醒' : '设置降价提醒' }}
            </button>
          </template>
          <p v-else>当前价格已无需设置更低的目标价。</p>
          <button v-if="target" class="cancel" type="button" :disabled="busy" @click="save(null)">取消降价提醒</button>
        </form>
        <button v-else class="button-primary" type="button"
          @click="router.push({ path: '/login', query: { redirect: '/product/' + encodeURIComponent(product.id) + '?watch=price' } })">
          登录后设置降价提醒
        </button>
        <ol v-if="prices.length > 1" aria-label="会员价记录">
          <li v-for="(row, i) in history.list" :key="i"><time>{{ formatStoreTime(row.observed_at) }}</time> <b>¥{{ row.amount }}</b></li>
        </ol>
      </template>
      <p v-if="error" class="warning" role="alert">{{ error }} <button type="button" @click="load">重新加载</button></p>
    </div>
  </BottomSheet>
</template>

<style scoped>
.trigger, .choices, label, .numbers, li { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.trigger { color: var(--color-primary); font-weight: 650; min-height: 38px; }
.panel, form { display: grid; gap: 15px; font-size: 14px; color: var(--color-text-soft); }
.panel { padding: 4px; }
.summary { padding: 16px; border-radius: 20px; background: var(--color-primary-tint); overflow-wrap: anywhere; }
.summary p, label { font-weight: 650; color: var(--color-text); }
.numbers, li, label { justify-content: space-between; }
.numbers { margin: 14px 0 6px; font-size: 12px; }
.numbers b { display: block; font: 800 clamp(18px, 4vw, 24px) var(--font-display); color: var(--color-primary-deep); }
.numbers span:first-child b, .plot, .cancel { color: var(--color-primary); }
.plot { display: block; width: 100%; margin-bottom: 4px; }
input { width: 44%; border: 1px solid var(--color-border); border-radius: 12px; text-align: center; padding: 9px; font-size: 17px; }
.choices button { flex: 1; background: var(--color-bg-deep); border-radius: 14px; min-height: 40px; }
.choices [aria-pressed=true] { background: var(--color-primary-soft); color: var(--color-primary); font-weight: 700; }
.cancel, .warning button { min-height: 36px; text-decoration: underline; }
.warning { color: var(--color-danger); }
li { border-top: 1px solid var(--color-border); padding: 9px 0; font-variant-numeric: tabular-nums; }
</style>
