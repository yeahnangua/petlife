<script setup>
import { computed, ref } from 'vue'
import { formatStoreTime } from '../../../src/lib/storeTime.js'

const props = defineProps({ order: { type: Object, required: true }, disabled: Boolean, error: String })
const emit = defineEmits(['action'])
const preparing = computed(() => props.order.status === 'pendingPreparation')
const ready = computed(() => props.order.status === 'readyForPickup')
const value = ref('')
const code = computed(() => value.value.trim().normalize('NFKC'))
const valid = computed(() => /^\d{6}$/.test(code.value))
function collect() {
  if (valid.value && !props.disabled) emit('action', 'completed', { pickup_code: code.value })
}
</script>

<template>
  <section class="handoff">
    <h4>{{ order.pickup.store_name }} · 自提</h4>
    <p v-if="preparing">请先备好清单中的全部商品。确认后，顾客将收到到店取货通知。</p>
    <p v-if="order.pickup.ready_at">备货完成于 {{ formatStoreTime(order.pickup.ready_at) }}</p>
    <p v-if="order.received_at">已取货 · {{ formatStoreTime(order.received_at) }}</p>
    <form v-if="ready" @submit.prevent="collect">
      <label>顾客自提码
        <input v-model="value" type="text" inputmode="numeric" maxlength="6" autocomplete="off"
          placeholder="6 位数字" :disabled="disabled" required />
      </label>
      <button type="submit" :disabled="disabled || !valid">核对自提码</button>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <footer v-if="preparing || ready">
      <button type="button" class="cancel" :disabled="disabled"
        @click="emit('action', 'cancelled', { expected_status: order.status })">取消订单</button>
      <button v-if="preparing" type="button" :disabled="disabled" @click="emit('action', 'readyForPickup')">备货完成</button>
      <small v-else>核销成功后再交付商品</small>
    </footer>
  </section>
</template>

<style scoped>
.handoff { background: #eaf3e9; color: #183d2c; padding: 18px; border-radius: 18px; display: grid; gap: 13px; overflow-wrap: anywhere; min-width: 0; }
.handoff :is(p,small) { font-size: 14px; }
.handoff p[role=alert] { color: #942a1a; }
form, footer { display: flex; gap: 10px; justify-content: space-between; align-items: center; flex-wrap: wrap; }
form { align-items: end; }
label { display: grid; flex: 1 1 160px; gap: 6px; font-size: 14px; min-width: 0; }
input { width: 100%; min-width: 0; height: 46px; padding: 0 12px; border: 1px solid #a7bcaf; border-radius: 12px; background: white; font-size: 18px; letter-spacing: .15em; }
button { background: #164937; color: white; font-weight: 600; min-height: 46px; border: 0; border-radius: 24px; padding: 0 18px; }
button:disabled { opacity: .6; }
.cancel { background: white; color: #942a1a; }
</style>
