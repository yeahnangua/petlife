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
