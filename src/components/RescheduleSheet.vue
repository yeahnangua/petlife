<script setup>
import { activeOffer } from '@/lib/waitlist'
import { useWaitlistStore } from '@/stores/waitlist'
import { ref, watch } from 'vue'
import BottomSheet from './BottomSheet.vue'
import { getStoreSlots } from '@/api/public'
import { rescheduleBooking } from '@/api/user'
import { buildStoreDates, slotText } from '@/lib/storeTime'

const props = defineProps({ booking: { type: Object, required: true } })
const emit = defineEmits(['close', 'saved', 'refresh'])
const days = buildStoreDates()
const waitlist = useWaitlistStore()
const date = ref(days.find(day => day.date === props.booking.booking_date)?.date || days[0].date)
const slotId = ref('')
const slots = ref([])
const loading = ref(false)
const saving = ref(false)
const message = ref('')
let version = 0
const isCurrent = slot => date.value === props.booking.booking_date && slot.id === props.booking.time_slot_id

async function load() {
  const ticket = ++version
  loading.value = true
  slotId.value = ''
  slots.value = []
  message.value = ''
  try {
    const [result] = await Promise.all([
      getStoreSlots(props.booking.store_id, { date: date.value, serviceId: props.booking.service_id }),
      waitlist.fetch()
    ])
    if (ticket !== version) return
    slots.value = result.list.map(slot => {
      const offer = !waitlist.error && !slot.started && !slot.paused &&
        activeOffer(waitlist.list, props.booking.store_id, date.value, slot.id)
      return offer ? { ...slot, isAvailable: true, offer: offer.id } : slot
    })
  } catch {
    if (ticket === version) message.value = '时段加载失败，请重试'
  } finally {
    if (ticket === version) loading.value = false
  }
}
watch(date, load, { immediate: true })

async function save() {
  if (!slotId.value || saving.value || loading.value) return
  saving.value = true
  try {
    const slot = slots.value.find(item => item.id === slotId.value && item.isAvailable)
    if (!slot) return
    const { booking } = await rescheduleBooking(props.booking.id, {
      booking_date: date.value, time_slot_id: slotId.value,
      ...(slot.offer ? { waitlist_id: slot.offer } : {}),
      confirmation: { slot: slot.label, start: slot.start_time },
      previous_date: props.booking.booking_date, previous_slot_id: props.booking.time_slot_id
    })
    emit('saved', booking)
  } catch (error) {
    if (['booking has changed', 'booking cannot be rescheduled'].includes(error.message)) {
      emit('refresh')
    } else if (['time slot has started', 'time slot is full', 'time slot not found', 'time slot has changed'].includes(error.message)) {
      await load()
      message.value = '这个时段已不可约，原预约保留，请重新选择'
    } else {
      message.value = '暂时无法确认改期结果，请重试或刷新详情'
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <BottomSheet open title="更改预约时间" @close="!saving && emit('close')">
    <div class="move">
      <p>原预约 · {{ booking.scheduled_at }}（北京时间）</p>
      <p>保留原门店、服务和优惠，改期成功后才释放原时段。</p>
      <div class="move__days">
        <button v-for="d in days" :key="d.date" :aria-pressed="d.date === date" :disabled="saving"
          @click="date = d.date">{{ d.label }}<small>{{ d.weekday }}</small></button>
      </div>
      <p v-if="loading" role="status">查询余量中…</p>
      <div v-else-if="slots.length" class="move__slots">
        <button v-for="s in slots" :key="s.id" :disabled="saving || !s.isAvailable || isCurrent(s)"
          :aria-pressed="s.id === slotId" @click="slotId = s.id">
          {{ slotText(s) }}
          <small>{{ isCurrent(s) ? '当前预约' : s.started ? '已开始' : s.paused ? '暂停预约' : s.offer ? '候补已保留' : s.isAvailable ? '余 ' + s.remaining : '已约满' }}</small>
        </button>
      </div>
      <button v-else class="button-secondary" :disabled="saving" @click="load">重新查询</button>
      <p v-if="message" role="alert">{{ message }}</p>
      <button class="button-primary" :disabled="!slotId || loading || saving" @click="save">
        {{ saving ? '改期中…' : '确认改期' }}
      </button>
    </div>
  </BottomSheet>
</template>

<style scoped>
.move { display: grid; gap: 14px; padding: 0 18px 20px; font-size: 14px; color: var(--color-text-soft); }
.move p:first-child { color: var(--color-text); font-weight: 650; }
.move__days, .move__slots { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.move__slots { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.move [aria-pressed] { background: var(--color-bg); border-radius: 12px; font-weight: 600; padding: 11px 0; font-size: clamp(11px, 3.4vw, 15px); }
.move [aria-pressed=true] { background: var(--color-primary-deep); color: white; }
.move small { display: block; font-weight: 400; }
.move [role=alert] { color: var(--color-danger); }
</style>
