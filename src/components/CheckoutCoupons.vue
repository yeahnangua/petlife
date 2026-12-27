<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { claimCoupon } from '@/api/user'
import { useCouponStore } from '@/stores/coupons'
import { bestSaving, betterOffer, couponValue } from '@/lib/couponChoice'
import { formatCurrency } from '@/lib/pricing'
import { formatStoreTime } from '@/lib/storeTime'
import IconSvg from './IconSvg.vue'

const props = defineProps({
  subtotal: { type: Number, required: true },
  target: { type: String, required: true },
  disabled: Boolean
})
const selected = defineModel({ type: String, default: '' })
const pending = defineModel('pending', { type: Boolean, default: false })
const wallet = useCouponStore()
const best = computed(() => bestSaving(wallet.availableCoupons, props.subtotal))
const offer = computed(() => betterOffer(wallet.offers, props.target, props.subtotal, best.value))
const notice = ref('')
const ticketId = ref('')
const warning = ref('')
watch(selected, () => { if (!pending.value) notice.value = '' }, { flush: 'sync' })
let active = true
onBeforeUnmount(() => { active = false })

async function refresh(wanted) {
  const list = await wallet.fetchCoupons({ target: props.target, subtotal: props.subtotal, offers: 1 })
  if (!active) return
  if (wallet.error && wanted) ticketId.value = wanted
  else ticketId.value = ''
  const match = list.find(item => item.id === wanted && item.available)
  if (match) {
    selected.value = wanted
    notice.value = '已领取并选用「' + match.name + '」'
  } else {
    if (!list.some(item => item.id === selected.value && item.available)) selected.value = ''
    if (wanted) warning.value = '已领券，暂未能选用，请核对券包和应付金额。'
  }
}

async function update(ticket) {
  if (props.disabled || pending.value) return
  pending.value = true
  warning.value = notice.value = ''
  try {
    let wanted = ticketId.value
    if (ticket) {
      try {
        const result = await claimCoupon(ticket.id)
        wanted = result.item.id
      } catch (error) {
        warning.value = error.status === 409 ? error.message : '暂时无法确认领券结果，请核对券包。'
      }
    }
    if (active) await refresh(wanted)
  } finally {
    if (active) pending.value = false
  }
}
</script>

<template>
  <div class="coupons" :aria-busy="pending">
    <p v-if="warning" role="alert">{{ warning }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="wallet.error" role="alert">暂时无法读取优惠券，当前未抵扣。
      <button type="button" :disabled="pending || disabled" @click="update()">重试</button>
    </p>
    <div v-if="offer" class="offer">
      <IconSvg name="coupon" :size="25" />
      <div>
        <strong>{{ offer.name }}</strong>
        <small>本次可减 {{ formatCurrency(couponValue(offer, subtotal)) }}，与其他券不叠加</small>
        <small v-if="offer.validTo">有效至 {{ formatStoreTime(offer.validTo).slice(0,16) }}</small>
      </div>
      <button type="button" :disabled="disabled || pending" @click="update(offer)">{{ pending ? '领取中…' : '领取并使用' }}</button>
    </div>
    <template v-if="wallet.availableCoupons.length">
      <label v-for="coupon in wallet.availableCoupons" :key="coupon.id" :class="{ active: selected === coupon.id }">
        <input v-model="selected" type="radio" name="coupon" :value="coupon.id" :disabled="disabled || pending" />
        <span>
          <strong>{{ coupon.name }}</strong> <b v-if="best?.id === coupon.id">推荐</b>
          <small>{{ coupon.description || `满 ${coupon.minOrderAmount} 减 ${coupon.amount}` }}</small>
          <small v-if="coupon.validTo">有效至 {{ formatStoreTime(coupon.validTo).slice(0,16) }}</small>
        </span>
        <strong class="value">−{{ formatCurrency(couponValue(coupon, subtotal)) }}</strong>
      </label>
      <label :class="{ active: !selected }">
        <input v-model="selected" type="radio" name="coupon" value="" :disabled="disabled || pending" />
        本次不使用优惠券
      </label>
    </template>
    <details v-if="wallet.checkoutUnavailableCoupons.length">
      <summary>本次不可用（{{ wallet.checkoutUnavailableCoupons.length }}）</summary>
      <div v-for="coupon in wallet.checkoutUnavailableCoupons" :key="coupon.id" class="unavailable">
        <strong>{{ coupon.name }}</strong> · {{ formatCurrency(coupon.amount) }}
        <small>{{ coupon.unavailableReason }}{{ coupon.walletActive && coupon.minOrderAmount > subtotal
          ? '，还差 ' + formatCurrency(coupon.minOrderAmount - subtotal) : '' }}</small>
      </div>
    </details>
    <p v-if="!wallet.error && !wallet.items.some(row => row.status === 'available') && !offer">暂无可用优惠券</p>
  </div>
</template>

<style scoped>
.coupons { display: grid; grid-template-columns: minmax(0,1fr); gap: 8px; font-size: 14px; overflow-wrap: anywhere; }
label, .offer { display: grid; grid-template-columns: auto minmax(0,1fr) auto; gap: 10px; align-items: center; padding: 13px; border-radius: 15px; }
label { border: 1px solid var(--color-border); cursor: pointer; }
label.active { background: var(--color-primary-tint); border-color: var(--color-primary); }
input { appearance: auto; -webkit-appearance: radio; width: 18px; height: 18px; accent-color: var(--color-primary); margin: 0; }
label:focus-within { outline: 2px solid var(--color-primary); }
b { display: inline-block; font-size: 11px; border-radius: 6px; color: var(--color-success); background: var(--color-success-soft); padding: 1px 5px; }
.value { color: var(--color-primary); font-family: var(--font-display); font-size: 18px; }
small { display: block; color: var(--color-text-soft); margin-top: 3px; font-size: 12px; }
.offer { background: #fff1d0; color: #774313; border: 1px dashed #ce9d58; }
.offer button { color: #fffaf3; font-size: 13px; font-weight: 650; min-height: 40px; padding: 8px 13px; border-radius: 18px; background: #823516; }
.unavailable { border-top: 1px solid var(--color-border-soft); padding-block: 10px; }
summary { padding: 10px 0; cursor: pointer; }
details, p { color: var(--color-text-soft); font-size: 13px; }
[role=status] { color: var(--color-success); }
[role=alert] { color: var(--color-danger); }
[role=alert] button { font-weight: 650; text-decoration: underline; min-height: 36px; }
@media(max-width: 500px) {
  .offer { grid-template-columns: auto minmax(0,1fr); }
  .offer button { grid-column: 1 / -1; }
  label { padding: 10px; gap: 7px; }
}
</style>
