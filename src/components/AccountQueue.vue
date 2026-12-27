<script setup>
defineProps({ stats: { type: Object, required: true } })
const actions = [
  ['pendingShipment', '待发货', '/orders?status=pendingShipment'],
  ['pendingReceipt', '待收货', '/orders?status=pendingReceipt'],
  ['pendingPreparation', '待备货', '/orders?status=pendingPreparation'],
  ['readyForPickup', '待自提', '/orders?status=readyForPickup'],
  ['pendingService', '待到店', '/orders?kind=service&status=pendingService']
]
</script>

<template>
  <nav class="queue surface-card" aria-label="订单进度">
    <RouterLink v-for="[key, label, path] in actions" :key="key" :to="path">
      <strong :class="{ active: stats[key] }">{{ stats[key] ?? 0 }}</strong>{{ label }}
    </RouterLink>
  </nav>
</template>

<style scoped>
.queue { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); padding: 14px 0; border-radius: var(--radius-lg); }
.queue a { display: grid; justify-items: center; gap: 4px; color: var(--color-text-soft); font-size: 13px; }
.queue a + a { border-left: 1px solid var(--color-border); }
.queue strong { font: 750 22px/1.2 var(--font-display); color: var(--color-text); }
.queue .active { color: #a34223; }
</style>
