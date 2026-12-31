<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { getStoreSlots } from '@/api/public'
import { rescheduleBooking } from '@/api/user'
import { adaptStoreSlot } from '@/adapters/catalog'
import { buildStoreDates, slotText, withStoreWeek } from '@/lib/storeTime'
import {
  activeOffer, activeWaiting, canBookSlot, canJoinWaitlist, countdown, offerSecondsLeft, reschedulePayload,
  slotAvailabilityText, waitlistLink
} from '@/lib/waitlist'
import { useWaitlistStore } from '@/stores/waitlist'
import BottomSheet from './BottomSheet.vue'

const props = defineProps({ booking: { type: Object, required: true } })
const emit = defineEmits(['close', 'saved', 'refresh'])
const waitlist = useWaitlistStore()
const days = ref(buildStoreDates())
const date = ref(days.value.find(day => day.date === props.booking.booking_date)?.date || days.value[0].date)
const slots = ref([])
const selected = ref(null)
const loading = ref(false)
const saving = ref(false)
const message = ref('')
const notice = ref('')
const joinedId = ref(null)
const now = ref(Date.now())
let version = 0
let timer

const entries = computed(() => waitlist.error ? [] : waitlist.list.filter(item => item.store_id === props.booking.store_id))
const secondsLeft = entry => offerSecondsLeft(entry.expires_at, now.value + waitlist.clockOffset)
const expired = computed(() => selected.value?.offer && !secondsLeft(selected.value.offer))
const hasQueue = computed(() => entries.value.some(item => item.status === 'waiting' || item.status === 'offered'))

function dayHint(day) {
  const sameDay = entries.value.filter(item => item.booking_date === day.date)
  if (sameDay.some(item => item.status === 'offered' && secondsLeft(item))) return '已保留'
  if (sameDay.some(item => item.status === 'waiting')) return '候补中'
  if (day.remaining === undefined) return ''
  return day.remaining ? '余' + day.remaining : '无余量'
}

function choice(slot) {
  if (date.value === props.booking.booking_date && slot.id === props.booking.time_slot_id) return { slot, hint: '当前预约' }
  if (slot.started) return { slot, hint: '已开始' }
  const store = props.booking.store_id
  const offer = activeOffer(entries.value, store, date.value, slot.id)
  if (offer && !secondsLeft(offer)) return { slot, hint: '保留已过期' }
  const booked = !waitlist.error && waitlist.hasBooking(store, date.value, slot.id)
  if (canBookSlot(slot, offer)) {
    return { slot, offer, enabled: true, hint: offer ? '候补已保留' : slotAvailabilityText(slot, booked) }
  }
  const waiting = activeWaiting(entries.value, store, date.value, slot.id)
  if (waiting) return { slot, hint: '候补第 ' + waiting.position + ' 位' }
  if (!booked && canJoinWaitlist(slot) && !waitlist.error) return { slot, enabled: true, join: true, hint: '已满 · 可候补' }
  return { slot, hint: slotAvailabilityText(slot, booked) }
}
const choices = computed(() => slots.value.map(choice))

async function load() {
  const ticket = ++version
  loading.value = true
  selected.value = null
  slots.value = []
  message.value = ''
  notice.value = ''
  try {
    const [result] = await Promise.all([
      getStoreSlots(props.booking.store_id, { date: date.value, serviceId: props.booking.service_id, week: 1 }),
      waitlist.fetch('week')
    ])
    if (ticket !== version) return
    now.value = Date.now()
    if (result.week?.length) {
      days.value = withStoreWeek(result.week)
      if (!days.value.some(day => day.date === date.value)) {
        date.value = days.value[0].date
        return
      }
    }
    slots.value = result.list.map(adaptStoreSlot)
  } catch {
    if (ticket === version) message.value = '时段加载失败，请重试'
  } finally {
    if (ticket === version) loading.value = false
  }
}
watch(date, load, { immediate: true })

function resume() {
  if (!document.hidden && !saving.value) load()
}
onMounted(() => {
  timer = setInterval(() => { now.value = Date.now() }, 1000)
  document.addEventListener('visibilitychange', resume)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', resume)
})

function select(item) {
  selected.value = item
  message.value = ''
  notice.value = ''
}

async function save() {
  if (!selected.value || saving.value || loading.value || expired.value) return
  const { slot, offer, join } = selected.value
  saving.value = true
  try {
    if (join) {
      const entry = await waitlist.join({
        store_id: props.booking.store_id, service_id: props.booking.service_id,
        booking_date: date.value, time_slot_id: slot.id,
        confirmation: { slot: slot.label, start: slot.start }
      })
      selected.value = null
      joinedId.value = entry.id
      notice.value = entry.status === 'offered' ? '名额已保留，请选择时段确认改期'
        : slotText(slot) + ' 已加入候补，当前第 ' + entry.position + ' 位。原预约仍有效。'
      return
    }
    const payload = reschedulePayload(props.booking, date.value, slot, offer?.id)
    const { booking } = await rescheduleBooking(props.booking.id, payload)
    emit('saved', booking)
  } catch (error) {
    if (['booking has changed', 'booking cannot be rescheduled'].includes(error.message)) {
      emit('refresh')
    } else if (error.status === 409 || error.status === 404) {
      await load()
      message.value = join ? error.message : '时段或保留名额已变化，原预约保留，请重新选择'
    } else {
      message.value = join ? '暂时无法确认登记结果，请刷新候补信息' : '暂时无法确认改期结果，请重试或刷新详情'
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <BottomSheet open title="更改预约时间" @close="!saving && emit('close')">
    <div class="move">
      <div class="move__summary">
        <strong>原预约 · {{ booking.scheduled_at }}</strong>
        <p>{{ booking.pet_name_snapshot }} · {{ booking.service_title_snapshot }}</p>
      </div>
      <div class="move__tools">
        <span>选择到店时间（北京时间）</span>
        <button type="button" :disabled="loading || saving" @click="load">刷新余量</button>
      </div>
      <div class="move__days">
        <button v-for="d in days" :key="d.date" :aria-pressed="d.date === date" :disabled="saving"
          @click="date = d.date">{{ d.label }}<small>{{ d.weekday }}</small><small>{{ dayHint(d) }}</small></button>
      </div>
      <p v-if="loading" role="status">查询余量中…</p>
      <div v-else-if="slots.length" class="move__slots">
        <button v-for="item in choices" :key="item.slot.id" :disabled="saving || !item.enabled"
          :class="{ 'move__full': item.join, 'move__offer': item.offer }"
          :aria-pressed="item.slot.id === selected?.slot.id" @click="select(item)">
          {{ slotText(item.slot) }}
          <small>{{ item.hint }}</small>
        </button>
      </div>
      <p v-else-if="!message">当天暂无场次，请选择其他日期。</p>
      <p v-if="waitlist.error && !loading" role="alert">候补信息加载失败，请刷新余量重试。</p>
      <p v-if="message" role="alert">{{ message }}</p>
      <p v-if="notice" role="status" class="move__notice">{{ notice }}</p>
      <p v-if="expired" role="alert">保留已到期，请刷新余量后重新选择。</p>
      <p v-else-if="selected?.join">登记后保留原预约。递补成功时，请在名额到期前手动确认改期。</p>
      <p v-else-if="selected?.offer">名额已保留，剩余 <strong role="timer">{{ countdown(secondsLeft(selected.offer)) }}</strong>。确认后释放原时段。</p>
      <p v-else-if="!notice">保留原门店、服务和优惠，改期成功后才释放原时段。</p>
      <div class="move__actions">
        <RouterLink v-if="(hasQueue || notice) && !saving" :to="waitlistLink(notice ? joinedId : selected?.offer?.id)">查看我的候补</RouterLink>
        <button class="button-primary" :disabled="!selected || expired || loading || saving" @click="save">
          {{ saving ? '处理中…' : selected?.join ? '登记候补' : '确认改期' }}
        </button>
      </div>
    </div>
  </BottomSheet>
</template>

<style scoped>
.move { display: grid; gap: 12px; padding-bottom: 4px; font-size: var(--text-sm); color: var(--color-text-soft); line-height: 1.5; overflow-wrap: anywhere; }
.move__summary { padding: 12px 14px; border-radius: 14px; background: var(--color-primary-tint); }
.move__summary strong { color: var(--color-text); font-size: var(--text-base); }
.move__tools, .move__actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.move__tools button, .move__actions a { color: var(--color-primary); font-weight: 650; min-height: 36px; display: inline-flex; align-items: center; }
.move__actions button { flex: 1; }
.move__days, .move__slots { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.move__slots { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.move [aria-pressed] { background: var(--color-bg); color: var(--color-text); border: 1px solid transparent; border-radius: 12px; font-weight: 650; padding: 9px 0; font-size: 14px; font-variant-numeric: tabular-nums; }
.move__days [aria-pressed] { font-size: 12px; }
.move [aria-pressed]:disabled { color: var(--color-text-mute); }
.move .move__full { background: var(--color-surface); color: var(--color-primary); border: 1px dashed currentColor; }
.move .move__offer, .move__notice { color: #225d49; background: #edf8f2; }
.move__notice { padding: 10px 12px; border-radius: 12px; }
.move [aria-pressed=true] { background: var(--color-primary-deep); color: white; border-color: transparent; }
.move small { display: block; font-weight: 450; font-size: 12px; }
.move [role=alert] { color: var(--color-danger); }
@media (max-width: 380px) {
  .move__days { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .move__slots { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
