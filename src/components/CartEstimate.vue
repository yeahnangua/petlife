<script setup>
import { computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useCouponStore } from '@/stores/coupons'
import { useCartStore } from '@/stores/cart'
import { formatCurrency, getOrderPriceBreakdown } from '@/lib/pricing'
import { bestSaving, betterOffer, couponValue, nextThreshold } from '@/lib/couponChoice'
import IconSvg from './IconSvg.vue'
import PriceText from './PriceText.vue'

defineProps({ disabled: Boolean })
const router = useRouter()
const wallet = useCouponStore()
const cart = useCartStore()
const subtotal = computed(() => cart.summary.subtotal)
const owned = computed(() => wallet.loading || wallet.error ? [] : wallet.accountAvailableCoupons)
const best = computed(() => bestSaving(owned.value, subtotal.value))
const estimate = computed(() => getOrderPriceBreakdown(cart.selectedItems, best.value))
const offer = computed(() => wallet.loading || wallet.error ? null
  : betterOffer(wallet.offers, 'product', subtotal.value, best.value))
const next = computed(() => nextThreshold(owned.value, subtotal.value, best.value))

function refresh() {
  if (!document.hidden) wallet.fetchCoupons({ target: 'product', offers: 1 })
}
onMounted(() => {
  refresh()
  document.addEventListener('visibilitychange', refresh)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', refresh))
</script>

<template>
  <aside class="bill" aria-label="结算预估">
    <div class="preview" v-if="cart.selectedItems.length">
      <h2>结算预估</h2>
      <div class="line">商品小计 <strong>{{ formatCurrency(subtotal) }}</strong></div>
      <div class="line">标准配送 <strong>+{{ formatCurrency(estimate.shipping) }}</strong></div>
      <div v-if="best" class="line saved">
        <span><IconSvg name="coupon" :size="17" />{{ best.name }}</span>
        <strong>−{{ formatCurrency(estimate.discount) }}</strong>
      </div>
      <div v-if="wallet.loading" role="status">正在核对可用优惠…</div>
      <div v-else-if="wallet.error" class="retry" role="status">
        暂未计入优惠 <button type="button" @click="refresh">重试</button>
      </div>
      <div v-else-if="offer" class="opportunity">
        <strong>结算时可再省 {{ formatCurrency(couponValue(offer, subtotal) - estimate.discount) }}</strong>
        <p>领取「{{ offer.name }}」后可抵 {{ formatCurrency(couponValue(offer, subtotal)) }}，与其他券不叠加。</p>
      </div>
      <div v-else-if="next" class="opportunity">
        <strong>距「{{ next.name }}」还差 {{ formatCurrency(next.minOrderAmount - subtotal) }}</strong>
        <p>满 {{ formatCurrency(next.minOrderAmount) }} 可减 {{ formatCurrency(next.amount) }}，每单限用一张券。</p>
        <div class="progress" aria-hidden="true"><i :style="{ width: (100 * subtotal / next.minOrderAmount) + '%' }" /></div>
      </div>
      <small>按标准配送和已领券计算，最终金额以结算页为准。</small>
    </div>
    <div class="pay">
      <div aria-live="polite">
        <span>已选 {{ cart.summary.selectedCount }} 件</span>
        <div><PriceText :value="estimate.payable" size="lg" /><small>预估</small></div>
      </div>
      <button type="button" class="button-primary cart__checkout" :disabled="disabled"
        @click="router.push('/order/confirm')">去结算 <IconSvg name="arrow-right" :size="16" /></button>
    </div>
  </aside>
</template>

<style scoped>
.bill { display: contents; }
@media (prefers-reduced-motion: no-preference) {
  .preview { animation: fade-up var(--dur-base) var(--ease-out) 110ms backwards; }
}
.preview, .pay { padding: 17px; border: 1px solid var(--color-border-soft); border-radius: 20px; background: white; }
.preview { display: grid; gap: 9px; font-size: 14px; overflow-wrap: anywhere; }
h2 { font-size: 18px; margin-bottom: 4px; }
.line, .line span, .pay, .pay > div div { display: flex; align-items: center; gap: 8px; }
.line, .pay { justify-content: space-between; }
.line strong { flex-shrink: 0; }
.line svg { flex-shrink: 0; }
.saved { color: var(--color-success); }
.opportunity { background: #fff1d6; color: #673f13; padding: 12px; border-radius: 14px; margin-block: 3px; }
.opportunity p { padding-top: 4px; font-size: 13px; }
.progress { height: 5px; border-radius: 6px; background: #eccfa4; overflow: hidden; margin-top: 10px; }
.progress i { display: block; background: #c55a20; border-radius: inherit; height: 100%; }
small, .pay > div > span { color: var(--color-text-soft); font-size: 12px; }
.retry { color: var(--color-warning); }
.retry button { font-weight: 650; text-decoration: underline; min-height: 34px; }
.pay { position: sticky; bottom: calc(var(--safe-bottom) + 10px); z-index: var(--z-sticky); box-shadow: var(--shadow-lg); padding: 11px 15px; }
.pay > div div { align-items: baseline; flex-wrap: wrap; gap: 2px 6px; }
.cart__checkout { min-width: 114px; gap: 8px; flex-shrink: 0; }
@media(min-width: 960px) {
  .bill { display: block; position: sticky; top: 90px; border-radius: 24px; background: white; border: 1px solid var(--color-border); padding: 22px; }
  .preview { border: none; padding: 0 0 16px; gap: 14px; }
  .pay { padding: 14px 0 0; border: none; border-top: 1px dashed var(--color-border); box-shadow: none; border-radius: 0; flex-wrap: wrap; }
  .pay button { flex: 1; }
}
@media(max-width: 359px) {
  .cart__checkout { padding: 0 14px; min-width: 96px; }
  .pay { padding: 9px 12px; }
}
</style>
