<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import OrderCard from '@/components/OrderCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { gsap, useGsapMotion } from '@/composables/useGsapMotion'
import { useAccountStore } from '@/stores/account'

const route = useRoute()
const router = useRouter()
const accountStore = useAccountStore()
const motionRoot = ref(null)
const orderIntroComplete = ref(false)
const orderIntroPending = ref(false)
let pendingOrderResults = false

const search = ref('')

const kindTabs = [
  { id: 'product', label: '商品订单' },
  { id: 'service', label: '服务预约' }
]

const productStatusTabs = [
  { id: 'all', label: '全部' },
  { id: 'pendingShipment', label: '待发货' },
  { id: 'pendingReceipt', label: '待收货' },
  { id: 'pendingPreparation', label: '待备货' },
  { id: 'readyForPickup', label: '待自提' },
  { id: 'completed', label: '已完成' },
  { id: 'cancelled', label: '已取消' }
]

const serviceStatusTabs = [
  { id: 'all', label: '全部' },
  { id: 'pendingService', label: '待服务' },
  { id: 'completed', label: '已完成' },
  { id: 'cancelled', label: '已取消' }
]

onMounted(() => {
  accountStore.fetchOrdersAndBookings()
})

function replaceQuery(nextQuery) {
  const mergedQuery = {
    ...route.query,
    ...nextQuery
  }

  Object.keys(mergedQuery).forEach((key) => {
    if (mergedQuery[key] === '' || mergedQuery[key] === undefined || mergedQuery[key] === null) {
      delete mergedQuery[key]
    }
  })

  router.replace({ path: '/orders', query: mergedQuery })
}

const activeKind = computed({
  get: () => route.query.kind === 'service' ? 'service' : 'product',
  set: (value) => replaceQuery({ kind: value, status: '' })
})

const activeStatus = computed({
  get: () => currentStatusTabs.value.find(tab => tab.id === route.query.status)?.id || 'all',
  set: (value) => replaceQuery({ status: value === 'all' ? '' : value })
})

const currentStatusTabs = computed(() =>
  activeKind.value === 'service' ? serviceStatusTabs : productStatusTabs
)

watch(activeKind, () => { search.value = '' })
const visibleOrders = computed(() => {
  const source = activeKind.value === 'service'
    ? accountStore.serviceBookings
    : accountStore.productOrders

  const query = search.value.trim().toLowerCase()
  return source.filter(order => {
    if (activeStatus.value !== 'all' && order.status !== activeStatus.value) return false
    if (!query) return true
    const fields = [order.orderNo, order.carrier, order.trackingNo, order.pickupStore, order.service?.title, order.store,
      order.pet?.name, order.scheduledAt, ...(order.items?.map(item => item.title) || [])]
    return fields.some(value => value?.toLowerCase().includes(query))
  })
})

const orderListKey = computed(() => [
  activeKind.value,
  activeStatus.value,
  visibleOrders.value.map((order) => order.id).join(',')
].join(':'))

useGsapMotion(
  motionRoot,
  ({ gsap }) => {
    orderIntroComplete.value = false
    orderIntroPending.value = true

    const orderItems = gsap.utils.toArray('.orders__stack > *')
    if (orderItems.length) {
      gsap.set(orderItems, { autoAlpha: 0, y: 24, scale: 0.96 })
    }

    function releaseOrderCards() {
      const currentOrderItems = gsap.utils.toArray('.orders__stack > *')
      const shouldAnimatePendingResults = pendingOrderResults
        && currentOrderItems.some((item) => !orderItems.includes(item))

      orderIntroComplete.value = true
      orderIntroPending.value = false
      pendingOrderResults = false

      if (shouldAnimatePendingResults) {
        animateOrderResults()
      }
    }

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })

    tl
      .from('.orders__head', { autoAlpha: 0, y: 16, duration: 0.42 })
      .from('.orders__kind', { autoAlpha: 0, y: 12, scale: 0.96, duration: 0.32 }, '-=0.16')
      .from('.orders__status', { autoAlpha: 0, y: 12, scale: 0.97, duration: 0.3 }, '-=0.14')
      .call(releaseOrderCards, null, '<0.14')

    if (orderItems.length) {
      tl.to(orderItems, {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        duration: 0.46,
        stagger: Math.min(0.06, 0.3 / orderItems.length),
        ease: 'back.out(1.16)',
        clearProps: 'transform,opacity,visibility'
      }, '<0.02')
    }
  }
)

watch(orderListKey, animateOrderResults, { flush: 'post' })

async function animateOrderResults() {
  if (!motionRoot.value || import.meta.env.MODE === 'test' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return
  }

  await nextTick()
  const orderItems = motionRoot.value.querySelectorAll('.orders__stack > *')
  if (!orderItems.length) return

  if (!orderIntroComplete.value) {
    pendingOrderResults = true
    gsap.set(orderItems, { autoAlpha: 0, y: 22, scale: 0.97 })
    return
  }

  gsap.fromTo(
    orderItems,
    { autoAlpha: 0, y: 22, scale: 0.97 },
    {
      autoAlpha: 1,
      y: 0,
      scale: 1,
      duration: 0.4,
      stagger: Math.min(0.05, 0.3 / orderItems.length),
      ease: 'power3.out',
      overwrite: true,
      clearProps: 'transform,opacity,visibility'
    }
  )
}
</script>

<template>
  <div
    ref="motionRoot"
    class="orders page-pad" data-restore-list="orders" :aria-busy="accountStore.loading"
    :class="{ 'orders--intro-pending': orderIntroPending }"
  >
    <header class="orders__head refill-entry">
      <p class="orders__eyebrow">ORDERS</p>
      <h1 class="orders__title font-display">我的订单</h1>
      <RouterLink class="refill-link" to="/replenishment">常购清单 <span aria-hidden="true">→</span></RouterLink>
    </header>

    <!-- 类型切换 -->
    <section class="orders__kind">
      <button
        v-for="tab in kindTabs"
        :key="tab.id"
        type="button"
        class="orders__tab orders__kind-tab"
        :class="{ 'is-active': activeKind === tab.id }"
        :aria-pressed="activeKind === tab.id"
        @click="activeKind = tab.id"
      >
        {{ tab.label }}
      </button>
    </section>

    <!-- 状态筛选 -->
    <section class="orders__status hide-scroll">
      <button
        v-for="tab in currentStatusTabs"
        :key="tab.id"
        type="button"
        class="orders__tab orders__status-tab"
        :class="{ 'is-active': activeStatus === tab.id }"
        :aria-pressed="activeStatus === tab.id"
        @click="activeStatus = tab.id"
      >
        {{ tab.label }}
      </button>
    </section>

    <input v-model="search" class="orders__search" type="search" autocomplete="off" aria-label="搜索当前记录"
      :placeholder="activeKind === 'service' ? '搜索预约号、门店、服务或宠物' : '搜索商品、门店、订单号或运单号'" />
    <div v-if="accountStore.loading" class="orders__stack">
      <SkeletonBlock variant="card" />
      <SkeletonBlock variant="card" />
    </div>

    <EmptyState v-else-if="accountStore.error" title="订单记录加载失败" :description="accountStore.error"
      action-label="重新加载" @action="accountStore.fetchOrdersAndBookings()" />
    <section v-else-if="visibleOrders.length" class="orders__stack">
      <OrderCard v-for="order in visibleOrders" :key="order.id" :order="order" />
    </section>
    <EmptyState v-else-if="search.trim()" title="没有找到匹配的记录" description="试试其他关键词或状态"
      action-label="清空搜索" @action="search = ''" />
    <EmptyState v-else icon="order" title="这个状态下还没有订单"
      :action-label="activeKind === 'service' ? '去预约' : '逛逛商品'"
      @action="router.push(activeKind === 'service' ? '/service' : '/products')" />
  </div>
</template>

<style scoped>
.orders__search { min-width: 0; width: 100%; border: 1px solid var(--color-border); background: var(--color-surface); border-radius: 24px; padding: 10px 17px; min-height: 44px; font-size: 16px; }
.orders {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
  padding-bottom: var(--space-6);
  align-content: start;
}

.orders__head {
  padding-top: calc(var(--safe-top) + var(--space-5));
}

.orders__eyebrow {
  color: var(--color-primary);
  font-size: var(--text-2xs);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-wider);
}

.orders__title {
  margin-top: 2px;
  font-size: var(--text-3xl);
  font-weight: var(--weight-semibold);
}

.orders__head,
.orders__kind,
.orders__status,
.orders__stack > * {
  will-change: transform, opacity;
}

.orders__kind {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border-radius: var(--radius-full);
  background: var(--color-surface-warm);
}

.orders__kind-tab {
  min-height: 38px;
  border-radius: var(--radius-full);
  color: var(--color-text-mute);
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
  transition: all var(--dur-base) var(--ease-out);
}

.orders__kind-tab.is-active {
  background: var(--color-primary-deep);
  color: var(--color-text-invert);
  font-weight: var(--weight-semibold);
  box-shadow: var(--shadow-sm);
}

.orders__status {
  display: flex;
  gap: 5px;
  overflow-x: auto;
  padding-bottom: 2px;
}

.orders__status-tab {
  flex-shrink: 0;
  min-height: 38px;
  padding: 0 clamp(8px, 2vw, 16px);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  transition: all var(--dur-base) var(--ease-out);
}

.orders__status-tab.is-active {
  border-color: var(--color-primary-soft);
  background: var(--color-primary-tint);
  color: var(--color-primary-deep);
  font-weight: var(--weight-semibold);
}

.orders__stack {
  display: grid;
  gap: var(--space-3);
}

.orders--intro-pending .orders__stack > * {
  opacity: 0;
  visibility: hidden;
  transform: translateY(22px) scale(0.97);
}
</style>
