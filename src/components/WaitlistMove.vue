<script setup>
import { computed, ref } from 'vue'
import { countdown, waitlistTime } from '@/lib/waitlist'
import BottomSheet from './BottomSheet.vue'

const props = defineProps({
  entry: { type: Object, required: true },
  current: Object,
  seconds: { type: Number, required: true },
  saving: Boolean
})
const emit = defineEmits(['close', 'confirm'])
// Keep the comparison stable if the queue refreshes while the customer is reading it.
const options = props.entry.reschedule_options
const selected = ref(options.length === 1 ? options[0] : null)
const changed = computed(() => {
  const { entry, current } = props
  if (!current || current.start_time !== entry.start_time || current.slot_label !== entry.slot_label) return true
  const visit = selected.value
  return visit && !current.reschedule_options?.some(item => item.id === visit.id &&
    item.booking_date === visit.booking_date && item.time_slot_id === visit.time_slot_id &&
    item.start_time === visit.start_time)
})
</script>

<template>
  <BottomSheet open title="改期已有预约" @close="!saving && emit('close')">
    <div class="transfer" :aria-busy="saving">
      <div class="transfer__target">
        <span>改至 <strong>{{ waitlistTime(entry) }}</strong></span>
        <span role="timer">剩余 {{ countdown(seconds) }}</span>
        <p>{{ entry.store_name }}</p>
      </div>
      <div v-if="options.length > 1" class="transfer__choices" role="group" aria-label="选择要改期的预约">
        <strong>选择要改期的预约</strong>
        <button v-for="visit in options" :key="visit.id" type="button" :aria-pressed="selected?.id === visit.id"
          :disabled="saving" @click="selected = visit">
          <strong>{{ visit.scheduled_at }}</strong>
          <span>{{ visit.pet_name }} · {{ visit.service_title }}</span>
          <small>预约号 {{ visit.booking_no }}</small>
        </button>
      </div>
      <div v-else class="transfer__original">
        <strong>原预约 · {{ selected.scheduled_at }}</strong>
        <span>{{ selected.pet_name }} · {{ selected.service_title }}</span>
        <small>预约号 {{ selected.booking_no }}</small>
      </div>
      <p v-if="!seconds" role="alert">保留名额已到期，请返回重新查看。</p>
      <p v-else-if="changed" role="alert">原预约或保留时段已变化，请返回重新核对。</p>
      <p v-else>改期成功后释放原时段，沿用原预约的宠物、服务、价格和优惠。</p>
      <div class="transfer__actions">
        <button type="button" class="button-secondary" :disabled="saving" @click="emit('close')">返回</button>
        <button type="button" class="button-primary" :disabled="saving || !selected || !seconds || changed"
          @click="emit('confirm', selected)">{{ saving ? '改期中…' : '确认改期' }}</button>
      </div>
    </div>
  </BottomSheet>
</template>

<style scoped>
.transfer, .transfer__choices { display: grid; gap: 12px; color: var(--color-text-soft); font-size: var(--text-md); line-height: 1.55; overflow-wrap: anywhere; }
.transfer__target { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; padding: 14px; border-radius: 16px; background: #fff4df; color: #70470f; }
.transfer__target strong { font: 750 var(--text-xl)/1.4 var(--font-display); font-variant-numeric: tabular-nums; }
.transfer__target p { width: 100%; }
.transfer__target [role=timer] { font-weight: 650; font-variant-numeric: tabular-nums; }
.transfer__original, .transfer__choices button { display: grid; gap: 3px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--color-border-soft); text-align: left; }
.transfer__choices button[aria-pressed=true] { border-color: var(--color-primary); background: var(--color-primary-tint); box-shadow: inset 0 0 0 1px var(--color-primary); }
.transfer__original strong, .transfer__choices strong { color: var(--color-text); }
.transfer small { font-size: var(--text-xs); color: var(--color-text-soft); }
.transfer [role=alert] { color: var(--color-danger); }
.transfer__actions { display: grid; grid-template-columns: 2fr 3fr; gap: 12px; }
</style>
