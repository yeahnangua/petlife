import { slotAvailability } from './storeSchedule.js'
import { checkConfirmation } from '../utils/confirmation.js'
import { withBookingReview } from './reviews.js'
import { pricingSnapshot } from '../utils/pricingSnapshot.js'
import { randomUUID } from 'node:crypto'
import { AppError } from '../utils/appError.js'
import { requireDateString, requireString } from '../utils/validators.js'
import {
  createBooking,
  findBookingById,
  listBookingsByUserId,
  moveBooking,
  findBookingRequest,
  saveBookingRequest,
  updateBookingStatus
} from '../repositories/bookingRepository.js'
import { findPetById } from '../repositories/petRepository.js'
import { findActiveServiceById } from '../repositories/serviceRepository.js'
import { findActiveStoreById, findStoreById } from '../repositories/storeRepository.js'
import { findEnabledTimeSlotById } from '../repositories/timeSlotRepository.js'
import { getRedeemableCoupon, markCouponUsed } from './couponService.js'
import { bookingStart, isStoreSlotStarted, scheduledAt } from '../utils/storeTime.js'
import {
  claimWaitlistOffer, fulfillWaitlistOnBooking, promoteWaitlist, reconcileWaitlist, withdrawReplacedWaitlist
} from './bookingWaitlist.js'

const BOOKING_STATUS_LABELS = {
  pendingService: '待服务',
  completed: '已完成',
  cancelled: '已取消'
}

function now() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

function formatBookingNumber(date = new Date()) {
  const parts = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
    String(date.getHours()).padStart(2, '0'),
    String(date.getMinutes()).padStart(2, '0'),
    String(date.getSeconds()).padStart(2, '0')
  ]

  return `BK${parts.join('')}${randomUUID().slice(0, 4).toUpperCase()}`
}

function getStatusLabel(status) {
  return BOOKING_STATUS_LABELS[status] ?? status
}

function getServicePrice(service) {
  return service.member_price ?? service.price
}

function canReschedule(row) {
  const start = bookingStart(row)
  return row.status === 'pendingService' && Boolean(start) &&
    !isStoreSlotStarted(row.booking_date, { start_time: start })
}

function mapBooking(row) {
  return {
    id: row.id,
    booking_no: row.booking_no,
    pet_id: row.pet_id,
    pet_name_snapshot: row.pet_name_snapshot,
    pet_type_snapshot: row.pet_type_snapshot,
    service_id: row.service_id,
    service_title_snapshot: row.service_title_snapshot,
    service_cover_snapshot: row.service_cover_snapshot,
    service_price_snapshot: row.service_price_snapshot,
    ...pricingSnapshot(row),
    coupon_id: row.coupon_id || '',
    coupon_name_snapshot: row.coupon_name_snapshot || '',
    store_id: row.store_id,
    store_name_snapshot: row.store_name_snapshot,
    time_slot_id: row.time_slot_id,
    time_slot_label_snapshot: row.time_slot_label_snapshot,
    booking_date: row.booking_date,
    start_time: bookingStart(row),
    duration_minutes: row.duration_snapshot,
    can_reschedule: canReschedule(row),
    can_cancel: canReschedule(row),
    scheduled_at: scheduledAt(row),
    status: row.status,
    status_label: row.status_label,
    contact_phone: row.contact_phone,
    note: row.note,
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

function loadOwnedBooking(db, userId, bookingId) {
  const booking = findBookingById(db, userId, bookingId)
  if (!booking) {
    throw new AppError(404, 40400, 'booking not found')
  }

  return booking
}

function validateBookingPayload(db, userId, payload) {
  const petId = requireString(payload.pet_id, 'pet_id')
  const serviceId = requireString(payload.service_id, 'service_id')
  const storeId = requireString(payload.store_id, 'store_id')
  const timeSlotId = requireString(payload.time_slot_id, 'time_slot_id')
  const bookingDate = requireDateString(payload.booking_date, 'booking_date')
  const contactPhone = requireString(payload.contact_phone, 'contact_phone')
  const note = payload.note == null ? '' : String(payload.note).trim()

  const pet = findPetById(db, userId, petId)
  if (!pet) {
    throw new AppError(404, 40400, 'pet not found')
  }

  const service = findActiveServiceById(db, serviceId)
  if (!service) {
    throw new AppError(404, 40400, 'service not found')
  }

  if (service.pet_type !== 'all' && service.pet_type !== pet.type) {
    throw new AppError(409, 40900, 'service is not available for pet type')
  }

  const store = findActiveStoreById(db, storeId)
  if (!store) {
    throw new AppError(404, 40400, 'store not found')
  }

  const timeSlot = findEnabledTimeSlotById(db, timeSlotId)
  if (!timeSlot) {
    throw new AppError(404, 40400, 'time slot not found')
  }

  return {
    pet,
    service,
    store,
    timeSlot,
    bookingDate,
    contactPhone,
    note
  }
}

function ensureSlotCapacity(db, storeId, bookingDate, timeSlot, now, claimedOfferId) {
  const [slot] = slotAvailability(db, storeId, bookingDate, [timeSlot], now)
  if (slot.started) throw new AppError(409, 40900, 'time slot has started')
  // A pause stops new admissions. Converting a verified hold keeps occupancy constant.
  if (slot.paused && claimedOfferId) return
  if (!slot.isAvailable) throw new AppError(409, 40900, 'time slot is full')
}

export function createUserBooking(db, userId, payload = {}) {
  const requestId = payload.request_id === undefined ? '' : requireString(payload.request_id, 'request_id')
  if (requestId.length > 100) throw new AppError(400, 40000, 'invalid request_id')

  const transaction = db.transaction(() => {
    const previous = requestId && findBookingRequest(db, userId, requestId)
    if (previous) return loadOwnedBooking(db, userId, previous.booking_id)
    const validated = validateBookingPayload(db, userId, payload)
    const at = new Date()
    reconcileWaitlist(db, at)
    const claimed = claimWaitlistOffer(db, userId, payload.waitlist_id, {
      storeId: validated.store.id,
      bookingDate: validated.bookingDate,
      timeSlotId: validated.timeSlot.id
    }, at)
    ensureSlotCapacity(db, validated.store.id, validated.bookingDate, validated.timeSlot, at, claimed)

    const timestamp = now()
    const subtotalAmount = getServicePrice(validated.service)
    const coupon = getRedeemableCoupon(db, userId, payload.coupon_id, subtotalAmount, 'service')
    const discountAmount = coupon ? Math.min(coupon.discount_amount, subtotalAmount) : 0
    const record = {
      id: `booking_${randomUUID().slice(0, 8)}`,
      booking_no: formatBookingNumber(),
      user_id: userId,
      pet_id: validated.pet.id,
      pet_name_snapshot: validated.pet.name,
      pet_type_snapshot: validated.pet.type,
      service_id: validated.service.id,
      service_title_snapshot: validated.service.title,
      service_cover_snapshot: validated.service.cover_url,
      service_price_snapshot: subtotalAmount,
      subtotal_amount: subtotalAmount,
      discount_amount: discountAmount,
      payable_amount: Math.max(subtotalAmount - discountAmount, 0),
      coupon_id: coupon?.id ?? '',
      coupon_name_snapshot: coupon?.name ?? '',
      store_id: validated.store.id,
      store_name_snapshot: validated.store.name,
      time_slot_id: validated.timeSlot.id,
      time_slot_label_snapshot: validated.timeSlot.label,
      start_snapshot: validated.timeSlot.start_time,
      duration_snapshot: validated.service.duration_minutes,
      booking_date: validated.bookingDate,
      status: 'pendingService',
      status_label: getStatusLabel('pendingService'),
      contact_phone: validated.contactPhone,
      note: validated.note,
      created_at: timestamp,
      updated_at: timestamp
    }

    checkConfirmation(payload.confirmation, {
      service: record.service_title_snapshot,
      price: subtotalAmount,
      payable: record.payable_amount,
      duration: record.duration_snapshot,
      pet: record.pet_name_snapshot,
      store: record.store_name_snapshot,
      address: validated.store.address,
      slot: record.time_slot_label_snapshot,
      start: record.start_snapshot
    }, '服务、门店、时段或金额已变化，请刷新后重新确认')
    createBooking(db, record)
    if (requestId) saveBookingRequest(db, userId, requestId, record.id)
    if (payload.leave_waitlist_id !== undefined) withdrawReplacedWaitlist(db, payload.leave_waitlist_id, record, at)
    fulfillWaitlistOnBooking(db, userId, {
      storeId: validated.store.id,
      bookingDate: validated.bookingDate,
      timeSlotId: validated.timeSlot.id,
      bookingId: record.id,
      waitlistId: claimed
    }, at)
    if (coupon) {
      markCouponUsed(db, coupon.id, record.id, timestamp)
    }
    return record
  })

  return mapBooking(transaction.immediate())
}

export function getUserBookings(db, userId) {
  return listBookingsByUserId(db, userId).map(mapBooking)
}

export function getUserBookingDetail(db, userId, bookingId) {
  const booking = mapBooking(loadOwnedBooking(db, userId, bookingId))
  const store = findStoreById(db, booking.store_id)
  if (store) {
    booking.store_contact = { name: store.name, address: store.address, phone: store.phone, hours: store.business_hours }
  }
  return withBookingReview(db, booking)
}

export function cancelUserBooking(db, userId, bookingId, payload = {}) {
  return db.transaction(() => {
    const current = loadOwnedBooking(db, userId, bookingId)
    if (!canReschedule(current)) {
      throw new AppError(409, 40900, 'booking cannot be cancelled')
    }
    checkConfirmation(payload?.confirmation, {
      date: current.booking_date, slot: current.time_slot_id, start: bookingStart(current)
    }, '预约已改期，请刷新后重新确认')
    updateBookingStatus(db, {
      id: bookingId, user_id: userId, status: 'cancelled',
      status_label: getStatusLabel('cancelled'), updated_at: now()
    })
    promoteWaitlist(db, current.store_id, current.booking_date, current.time_slot_id, new Date())
    return getUserBookingDetail(db, userId, bookingId)
  }).immediate()
}

export function rescheduleUserBooking(db, userId, bookingId, payload = {}) {
  const date = requireDateString(payload.booking_date, 'booking_date')
  const slotId = requireString(payload.time_slot_id, 'time_slot_id')
  return db.transaction(() => {
    const current = loadOwnedBooking(db, userId, bookingId)
    if (!canReschedule(current)) throw new AppError(409, 40900, 'booking cannot be rescheduled')
    if (date === current.booking_date && slotId === current.time_slot_id) return mapBooking(current)
    if (payload.previous_date !== current.booking_date || payload.previous_slot_id !== current.time_slot_id) {
      throw new AppError(409, 40900, 'booking has changed')
    }
    if (!findActiveStoreById(db, current.store_id) || !findActiveServiceById(db, current.service_id)) {
      throw new AppError(409, 40900, 'booking cannot be rescheduled')
    }
    const slot = findEnabledTimeSlotById(db, slotId)
    if (!slot) throw new AppError(404, 40400, 'time slot not found')
    checkConfirmation(payload.confirmation, { slot: slot.label, start: slot.start_time }, 'time slot has changed')
    const at = new Date()
    reconcileWaitlist(db, at)
    const destination = { storeId: current.store_id, bookingDate: date, timeSlotId: slotId }
    const waitlistId = claimWaitlistOffer(db, userId, payload.waitlist_id, destination, at)
    if (payload.waitlist_id && !waitlistId) {
      throw new AppError(409, 40900, '保留名额已失效，请重新选择改期时间')
    }
    ensureSlotCapacity(db, current.store_id, date, slot, at, waitlistId)
    moveBooking(db, current, date, slot, now())
    fulfillWaitlistOnBooking(db, userId, { ...destination, bookingId, waitlistId }, at)
    promoteWaitlist(db, current.store_id, current.booking_date, current.time_slot_id, at)
    return getUserBookingDetail(db, userId, bookingId)
  }).immediate()
}
