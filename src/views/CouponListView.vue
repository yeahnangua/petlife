<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { claimCoupon } from '@/api/user'
import EmptyState from '@/components/EmptyState.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { formatStoreTime } from '@/lib/storeTime'
import { useCouponStore } from '@/stores/coupons'

const couponStore = useCouponStore()

const sections = computed(() => [
  { title: '待使用', coupons: couponStore.accountAvailableCoupons, active: true },
  { title: '暂不可用', coupons: couponStore.inactiveCoupons },
  { title: '已使用', coupons: couponStore.usedCoupons }
].filter((section) => section.coupons.length))

function couponTerms(coupon) {
  if (coupon.pending) return '尚未生效 · ' + formatStoreTime(coupon.validFrom) + ' 起可用'
  if (coupon.status === 'used') return '已使用'
  if (!coupon.walletActive) return coupon.unavailableReason
  const threshold = coupon.minOrderAmount ? '满 ' + coupon.minOrderAmount + ' 可用' : '无门槛'
  return threshold + ' · 有效期至 ' + formatStoreTime(coupon.validTo)
}

let active = true
const busy = ref('')
const notice = ref('')
function refresh() {
  return couponStore.fetchCoupons({ offers: 1 })
}
async function claim(offer) {
  if (busy.value) return
  busy.value = offer.id
  notice.value = ''
  try {
    await claimCoupon(offer.id)
    notice.value = '已领取「' + offer.name + '」，结算时可选择使用'
  } catch (error) {
    notice.value = error.message || '领券失败，请重试'
  } finally {
    if (active) await refresh()
    busy.value = ''
  }
}
onMounted(refresh)
onBeforeUnmount(() => { active = false })
</script>

<template>
  <div class="coupons page-pad">
    <header class="coupons__head">
      <p class="coupons__eyebrow">COUPONS</p>
      <h1 class="coupons__title font-display">我的优惠券</h1>
    </header>

    <p v-if="notice" class="wallet-notice" role="status">{{ notice }}</p>
    <div v-if="couponStore.loading" class="coupons__stack">
      <SkeletonBlock variant="card" />
      <SkeletonBlock variant="card" />
    </div>

    <EmptyState
      v-else-if="couponStore.error"
      icon="coupon"
      title="优惠券加载失败"
      :description="couponStore.error"
      action-label="重新加载"
      @action="refresh"
    />

    <template v-else-if="sections.length || couponStore.offers.length">
      <section v-if="couponStore.offers.length" class="coupons__stack">
        <h2 class="coupons__section-title">可领取 · 每个活动每人限领一次</h2>
        <article v-for="offer in couponStore.offers" :key="offer.id" class="coupons__item coupons__offer">
          <div class="coupons__amount"><small>¥</small><strong>{{ offer.amount }}</strong></div>
          <div class="coupons__body">
            <h3>{{ offer.name }}<span class="coupons__target">{{ offer.targetLabel }}</span></h3>
            <p>{{ offer.description }}</p>
            <span>{{ couponTerms({ ...offer, walletActive: true }) }}</span>
          </div>
          <button class="coupons__action" type="button" :disabled="!!busy" :aria-label="'领取' + offer.name" @click="claim(offer)">
            {{ busy === offer.id ? '领取中' : '领取' }}
          </button>
        </article>
      </section>
      <section v-for="section in sections" :key="section.title" class="coupons__stack">
        <h2 class="coupons__section-title">{{ section.title }} · {{ section.coupons.length }}</h2>
        <article v-for="coupon in section.coupons" :key="coupon.id" class="coupons__item surface-card"
          :class="{ 'coupons__item--muted': !section.active }">
          <div class="coupons__amount">
            <small>¥</small>
            <strong>{{ coupon.amount }}</strong>
          </div>
          <div class="coupons__body">
            <h3>{{ coupon.name }}<span class="coupons__target">{{ coupon.targetLabel }}</span></h3>
            <p>{{ coupon.description }}</p>
            <span>{{ couponTerms(coupon) }}</span>
          </div>
          <div v-if="section.active" class="coupons__links">
            <RouterLink v-if="coupon.targetType !== 'service'" to="/products" class="coupons__action">选商品</RouterLink>
            <RouterLink v-if="coupon.targetType !== 'product'" to="/service" class="coupons__action">约服务</RouterLink>
          </div>
        </article>
      </section>
      <p class="coupons__timezone">以上时间均为北京时间</p>
    </template>

    <EmptyState
      v-else
      icon="coupon"
      title="暂无优惠券"
      description="可用优惠券会在这里显示。"
      action-label="刷新"
      @action="refresh"
    />
  </div>
</template>

<style scoped>
.coupons {
  padding-top: var(--space-2);
  padding-bottom: var(--space-6);
}

.coupons__head {
  display: grid;
  gap: var(--space-1);
  margin-bottom: var(--space-5);
}

.coupons__eyebrow {
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-wider);
}

.coupons__title {
  font-size: var(--text-3xl);
}

.coupons__stack {
  display: grid;
  gap: var(--space-3);
}

.coupons__stack + .coupons__stack {
  margin-top: var(--space-6);
}

.coupons__section-title {
  color: var(--color-text-soft);
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
}

.coupons__item {
  display: grid;
  grid-template-columns: minmax(62px, auto) minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-md);
}

.coupons__amount {
  color: var(--color-coral);
  line-height: 1;
  max-width: 5.8rem;
  overflow-wrap: anywhere;
}

.coupons__amount small {
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
}

.coupons__amount strong {
  font-family: var(--font-display);
  font-size: var(--text-4xl);
}

.coupons__body {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}

.coupons__body h3 {
  overflow-wrap: anywhere;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
}

.coupons__target {
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  background: var(--color-primary-tint);
  color: var(--color-primary-deep);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
}

.coupons__body p,
.coupons__body span {
  color: var(--color-text-soft);
  font-size: var(--text-sm);
}

.coupons__item--muted { background: var(--color-surface-warm); }
.coupons__item--muted .coupons__amount { color: var(--color-text-soft); }
.coupons__timezone { margin-top: var(--space-4); color: var(--color-text-soft); font-size: var(--text-xs); }
.coupons__offer { background: #fff2dd; border: 1px dashed #ca814e; }
.coupons__action { display: grid; place-items: center; border-radius: 24px; color: white; background: #2e5744; min-height: 44px; padding: 8px 14px; font-size: 14px; font-weight: 700; }
.coupons__links { display: flex; gap: 6px; flex-wrap: wrap; }
.coupons__body, .wallet-notice { overflow-wrap: anywhere; }
.wallet-notice { color: #2c533d; background: #e7f3df; border-radius: 12px; padding: 12px; margin-bottom: 16px; }
@media (max-width: 550px) {
  .coupons__item { grid-template-columns: minmax(62px, auto) minmax(0, 1fr); }
  .coupons__links, .coupons__item > button { grid-column: 1/-1; }
  .coupons__action { flex: 1; }
}
</style>
