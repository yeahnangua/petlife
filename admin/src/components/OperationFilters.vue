<script setup>
import { useRoute, useRouter } from 'vue-router'
import { buildStoreDates } from '../../../src/lib/storeTime'

defineProps({ orders: Boolean, disabled: Boolean })
const route = useRoute()
const router = useRouter()
function change(field, value) {
  router.replace({ query: { ...route.query, [field]: value || undefined } })
}
</script>

<template>
  <div class="queue-filters">
    <label>创建日期
      <input type="date" :disabled="disabled" :max="buildStoreDates(1)[0].date" min="1900-01-01"
        :value="route.query.created || ''" @change="change('created', $event.target.value)" />
    </label>
    <button v-if="route.query.created" :disabled="disabled" @click="change('created', '')">清除日期</button>
    <label v-if="orders">交付方式
      <select :value="route.query.delivery || ''" :disabled="disabled" @change="change('delivery', $event.target.value)">
        <option value="">全部方式</option>
        <option value="shipping">快递配送</option>
        <option value="pickup">门店自提</option>
      </select>
    </label>
    <small v-if="route.query.created">按北京时间的{{ orders ? '下单' : '预约创建' }}日期筛选</small>
  </div>
</template>

<style scoped>
.queue-filters, label { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.queue-filters { gap: 10px 16px; }
input, select, button { background: white; border: 1px solid #dae4dc; border-radius: 10px; padding: 7px 10px; min-height: 40px; }
button { border: 0; background: #edf3eb; font-size: 13px; }
small { color: #52665c; font-size: 13px; }
@media (max-width: 600px) {
  .queue-filters { gap: 8px; }
  input, select { font-size: 14px; padding-inline: 6px; }
}
</style>
