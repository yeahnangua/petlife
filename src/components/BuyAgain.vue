<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getProductDetail } from '@/api/public'
import { adaptProductDetail } from '@/adapters/catalog'
import { checkoutError, directCheckout } from '@/lib/checkout'
import { formatCurrency } from '@/lib/pricing'
import PurchaseSheet from './PurchaseSheet.vue'

const props = defineProps({ item: { type: Object, required: true } })
const router = useRouter()
const loading = ref(false)
const error = ref('')
const product = ref(null)
const specs = ref({})
const quantity = ref(1)
const notice = ref('')
const values = computed(() => product.value.specs.map(group => specs.value[group.group]))
const complete = computed(() => values.value.every(Boolean))

async function review() {
  if (loading.value) return
  error.value = ''
  loading.value = true
  const line = props.item
  try {
    const data = await getProductDetail(line.productId, { cache: 'no-store' })
    const current = adaptProductDetail(data.item)
    if (current.id !== line.productId) throw new Error('商品已更新，请重新选购')
    if (current.stockStatus === 'soldOut' || current.stock < 1) throw new Error('暂时缺货，请稍后再试')
    const previous = line.specLabel === '默认规格' ? [] : line.specLabel.split(' · ')
    const same = previous.length === current.specs.length &&
      current.specs.every((group, i) => group.options.includes(previous[i]))
    specs.value = same ? Object.fromEntries(current.specs.map((group, i) => [group.group, previous[i]])) : {}
    quantity.value = Math.min(line.quantity, current.stock)
    notice.value = [
      same ? '已带入上次的规格，请核对后继续。' : '原规格已变更，请重新选择。',
      line.unitPrice !== current.memberPrice && '上次单价 ' + formatCurrency(line.unitPrice) + '，请确认现价。',
      line.quantity > current.stock && '数量已调整为当前可购上限。'
    ].filter(Boolean).join(' ')
    product.value = current
  } catch (reason) {
    error.value = checkoutError(reason)
  } finally {
    loading.value = false
  }
}

function confirm() {
  if (!complete.value || !product.value) return
  const destination = directCheckout(product.value, specs.value, quantity.value)
  product.value = null
  router.push(destination)
}
</script>

<template>
  <div class="repeat">
    <button type="button" :disabled="loading" :aria-label="'再次购买' + item.title" @click="review">
      {{ loading ? '查询中…' : '再次购买' }}
    </button>
    <slot />
    <p v-if="error" role="alert">{{ error }}</p>
    <PurchaseSheet v-if="product" open :product="product" v-model:quantity="quantity" action="buy"
      :selected-specs="specs" :selected-spec-label="complete ? values.join(' · ') || '默认规格' : ''"
      :complete="complete" @choose="(group, value) => specs[group] = value"
      @close="product = null" @confirm="confirm">
      <p class="repeat__notice">{{ notice }}</p>
    </PurchaseSheet>
  </div>
</template>

<style scoped>
.repeat { grid-column: 2 / -1; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.repeat > button {
  padding: 6px 14px;
  min-height: 36px;
  border-radius: 50px;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-primary-deep);
  background: var(--color-primary-tint);
}
.repeat [role=alert] { color: var(--color-danger); font-size: 13px; }
.repeat__notice { padding: 10px 12px; color: var(--color-warning); background: var(--color-warning-soft); border-radius: 12px; margin-top: 12px; font-size: 13px; }
</style>
