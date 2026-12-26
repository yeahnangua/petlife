<script setup>
import { computed, ref } from 'vue'

defineProps({ disabled: Boolean })
const emit = defineEmits(['ship'])
const carrier = ref('')
const tracking = ref('')
const valid = computed(() => carrier.value.trim() && /^[A-Za-z0-9][A-Za-z0-9-]{4,39}$/.test(tracking.value.trim()))
</script>

<template>
  <form class="shipment" @submit.prevent="valid && !disabled && emit('ship', { carrier: carrier.trim(), tracking_no: tracking.trim() })">
    <h4>登记发货</h4>
    <div class="shipment__fields">
      <label>快递公司
        <input v-model="carrier" required maxlength="40" placeholder="输入或选择公司" list="carrier-options" :disabled="disabled" />
        <datalist id="carrier-options">
          <option v-for="name in ['顺丰速运', '京东物流', '中通快递', '圆通速递', '申通快递', '韵达快递', '中国邮政']" :key="name" :value="name" />
        </datalist>
      </label>
      <label>运单号
        <input v-model="tracking" required maxlength="40" placeholder="5 至 40 位字母、数字或短横线" :disabled="disabled"
          autocomplete="off" spellcheck="false" />
      </label>
    </div>
    <div class="shipment__foot">
      <small>发货后顾客可查看运单并确认收货。</small>
      <button type="submit" :disabled="disabled || !valid">确认发货</button>
    </div>
  </form>
</template>

<style scoped>
.shipment { padding: 16px; background: #f1f6ee; border: 1px solid #d6e4d6; border-radius: 18px; display: grid; gap: 14px; }
.shipment__fields { display: grid; gap: 12px; grid-template-columns: minmax(120px, 2fr) minmax(200px, 3fr); }
.shipment label { display: grid; gap: 6px; color: #374d40; font-size: 14px; }
.shipment input { width: 100%; min-width: 0; padding: 10px 12px; border-radius: 10px; background: white; border: 1px solid #c5d2c1; }
.shipment__foot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; color: #415c4a; }
.shipment button { border: 0; border-radius: 24px; min-height: 42px; padding-inline: 20px; color: white; background: #26523c; }
.shipment button:disabled { opacity: .55; cursor: default; }
@media (max-width: 1100px) { .shipment__fields { grid-template-columns: minmax(0, 1fr); } }
</style>
