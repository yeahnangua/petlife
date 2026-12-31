import { formatStoreTime, slotText } from './storeTime'

export const WAITLIST_OFFER_MINUTES = 30

export function waitlistEntryId(value) {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? value : undefined
}

export function waitlistLink(id) {
  const entry = waitlistEntryId(String(id))
  return entry ? '/waitlist?entry=' + entry : '/waitlist'
}

export function offerDeadline(expiresAt) {
  if (!expiresAt) return null
  const instant = Date.parse(expiresAt.replace(' ', 'T') + 'Z')
  return Number.isFinite(instant) ? instant : null
}

export function offerSecondsLeft(expiresAt, now = Date.now()) {
  const deadline = offerDeadline(expiresAt)
  return deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000))
}

export function countdown(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0))
  return String(Math.floor(safe / 60)).padStart(2, '0') + ':' + String(safe % 60).padStart(2, '0')
}

export function storeClock(expiresAt) {
  return formatStoreTime(expiresAt).slice(11, 16)
}

export function activeOffer(list, storeId, date, slotId) {
  return (list || []).find(item => item.status === 'offered' && item.store_id === storeId &&
    item.booking_date === date && item.time_slot_id === slotId) ?? null
}

export function activeWaiting(list, storeId, date, slotId) {
  return (list || []).find(item => item.status === 'waiting' && item.store_id === storeId &&
    item.booking_date === date && item.time_slot_id === slotId) ?? null
}

export function waitlistBookingLink(entry) {
  if (!entry?.service_id) return { path: '/service' }
  return {
    path: '/booking/confirm',
    query: {
      service: entry.service_id,
      store: entry.store_id,
      date: entry.booking_date,
      slot: entry.time_slot_id,
      ...(entry.start_time ? { start: entry.start_time } : {}),
      waitlist: String(entry.id)
    }
  }
}

export function canBookSlot(slot, offer) {
  return Boolean(slot && !slot.started && (offer || (!slot.paused && slot.available)))
}

export function canJoinWaitlist(slot) {
  return Boolean(slot && !slot.available && !slot.started && !slot.paused)
}

export function slotAvailabilityText(slot, booked) {
  if (slot.started) return '已开始'
  if (slot.available) return (booked ? '已预约 · ' : '') + '余 ' + slot.remaining
  if (booked) return '已预约'
  if (slot.paused) return '暂停预约'
  return slot.waiting ? '已约满 · ' + slot.waiting + ' 人候补' : '已约满'
}

export function reschedulePayload(booking, date, slot, offerId) {
  return {
    previous_date: booking.booking_date,
    previous_slot_id: booking.time_slot_id,
    previous_start: booking.start_time,
    booking_date: date,
    time_slot_id: slot.id,
    confirmation: { slot: slot.label, start: slot.start },
    ...(offerId ? { waitlist_id: offerId } : {})
  }
}

export function waitlistConfirmLink({ serviceId, storeId, date, slot }) {
  if (!serviceId || !storeId || !date || !slot?.id) return { path: '/service' }
  return {
    path: '/booking/confirm',
    query: {
      service: serviceId,
      store: storeId,
      date,
      slot: slot.id,
      join: '1',
      ...(slot.start ? { start: slot.start } : {})
    }
  }
}

export function waitlistTime(entry) {
  const date = String(entry?.booking_date || '').slice(5).replace('-', '/')
  return [date, slotText({ label: entry?.slot_label, start: entry?.start_time })].filter(Boolean).join(' ')
}
