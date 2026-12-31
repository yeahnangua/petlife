<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import OrderCard from '@/components/OrderCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { useListMotion } from '@/composables/useGsapMotion'
import { useAccountStore } from '@/stores/account'

const route = useRoute()
const router = useRouter()
const accountStore = useAccountStore()
const motionRoot = ref(null)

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

useListMotion(motionRoot, {
  heading: '.orders__head',
  controls: '.orders__kind, .orders__status, .orders__search',
  results: '.orders__stack',
  items: () => accountStore.loading ? null : visibleOrders.value
})
</script>

<template>
  <div
    ref="motionRoot"
    class="orders page-staged page-pad" data-restore-list="orders" :aria-busy="accountStore.loading"
  >
    <header class="orders__head refill-entry">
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

.orders__title {
  font-size: clamp(24px, 3vw, 32px);
  font-weight: var(--weight-semibold);
}

.orders__kind {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border-radius: var(--radius-full);
  background: var(--color-surface-warm);
}

.orders__tab {
  transition: color var(--dur-fast), background-color var(--dur-fast), border-color var(--dur-fast);
}

.orders__kind-tab {
  min-height: 38px;
  border-radius: var(--radius-full);
  color: var(--color-text-mute);
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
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

@media (min-width: 760px) {
  .orders { grid-template-columns: minmax(0, 1fr) minmax(300px, 44%); }
  .orders__head, .orders__status, .orders__stack, .orders > :last-child { grid-column: 1 / -1; }
  .orders__search { grid-area: 2 / 2; }
  .orders__kind { max-width: 360px; }
}
</style>
