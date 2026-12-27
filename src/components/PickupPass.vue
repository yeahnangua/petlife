<script setup>
import { computed } from 'vue'
import { formatStoreTime } from '@/lib/storeTime'
import IconSvg from './IconSvg.vue'

const props = defineProps({ order: { type: Object, required: true } })
const branch = computed(() => props.order.pickup)
const tel = computed(() => {
  const value = branch.value.phone?.replace(/[ ()-]/g, '')
  return /^\+?\d{7,15}$/.test(value) ? 'tel:' + value : ''
})
</script>

<template>
  <section class="pass" aria-label="到店自提">
    <header><IconSvg name="location" :size="19" />到店自提<span>免运费</span></header>
    <div class="branch">
      <h3>{{ branch.store_name }}</h3>
      <p>{{ branch.address }}</p>
      <div class="hours">
        <span><IconSvg name="clock" :size="15" />{{ branch.business_hours }}</span>
        <a v-if="tel" :href="tel"><IconSvg name="phone" :size="16" />联系门店</a>
      </div>
      <p>提货人　{{ order.receiver }} · {{ order.receiverPhone }}</p>
      <p v-if="order.remark">备注　{{ order.remark }}</p>
    </div>
    <div v-if="order.status === 'readyForPickup'" class="code">
      <b>自提码</b>
      <strong>{{ branch.code }}</strong>
      <p>请在门店核对商品后，向店员出示此码。</p>
      <small>备好于 {{ formatStoreTime(branch.ready_at).slice(5, 16) }}</small>
    </div>
    <div v-else-if="order.status === 'pendingPreparation'" class="notice">
      <IconSvg name="bell" :size="20" />
      <p>请等门店备好货再出发。备货完成后，你会收到站内消息，自提码也会显示在这里。</p>
    </div>
    <div v-else class="notice">
      <IconSvg :name="order.receivedAt ? 'check' : 'close'" :size="20" />
      {{ order.receivedAt ? '已于 ' + formatStoreTime(order.receivedAt).slice(0, 16) + ' 取货' : '自提订单已取消' }}
    </div>
  </section>
</template>

<style scoped>
.pass { border-radius: 22px; background: #fff1df; color: #482b16; overflow: hidden; overflow-wrap: anywhere; }
header, .hours, .hours span, a, .notice { display: flex; align-items: center; gap: 7px; }
header { padding: 16px 20px 0; font-weight: 700; font-size: 15px; }
header span { margin-left: auto; padding: 3px 9px; border-radius: 12px; background: #fff; font-size: 12px; color: var(--color-success); }
.branch { display: grid; gap: 5px; padding: 12px 20px 18px; font-size: 14px; }
h3 { font-size: 18px; }
.hours { flex-wrap: wrap; justify-content: space-between; font-size: 13px; min-height: 32px; }
a { color: #8b3514; font-weight: 650; min-height: 36px; }
.code, .notice { border-top: 2px dashed #dcbb97; padding: 18px 20px; background: radial-gradient(circle at left top, var(--color-bg) 10px, transparent 11px), radial-gradient(circle at right top, var(--color-bg) 10px, transparent 11px); }
.notice { font-size: 14px; gap: 12px; }
.notice svg { flex: none; }
.code { display: grid; justify-items: center; gap: 5px; font-size: 14px; text-align: center; }
.code strong { font: 850 clamp(30px, 9vw, 44px)/1.25 var(--font-display); font-variant-numeric: tabular-nums; letter-spacing: .18em; margin-right: -.18em; }
</style>
