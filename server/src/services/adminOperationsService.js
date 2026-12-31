import { pickupStates, processPickup } from './storePickup.js'
import { promoteWaitlist } from './bookingWaitlist.js'
import { checkConfirmation } from '../utils/confirmation.js'
import { bookingStart, scheduledAt } from '../utils/storeTime.js'
import { pricingSnapshot } from '../utils/pricingSnapshot.js'
import { AppError } from '../utils/appError.js'
import { requireEnum, requireString } from '../utils/validators.js'
import {
  findBookingByIdForAdmin,
  listBookings,
  updateBookingStatus
} from '../repositories/bookingRepository.js'
import {
  findOrderByIdForAdmin,
  recordShipment,
  listOrders,
  updateOrderStatus
} from '../repositories/orderRepository.js'
import { ORDER_STATUS_LABELS, orderSummaries, orderSummary } from './orderSummary.js'
import { cancelUserOrder } from './orderService.js'

const BOOKING_STATUS_LABELS = {
  pendingService: '待服务',
  completed: '已完成',
  cancelled: '已取消'
}

function now() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

function mapBooking(row) {
  return {
    id: row.id,
    booking_no: row.booking_no,
    user_id: row.user_id,
    pet_id: row.pet_id,
    pet_name_snapshot: row.pet_name_snapshot,
    pet_type_snapshot: row.pet_type_snapshot,
    service_id: row.service_id,
    service_title_snapshot: row.service_title_snapshot,
    service_cover_snapshot: row.service_cover_snapshot,
    service_price_snapshot: row.service_price_snapshot,
    ...pricingSnapshot(row),
    coupon_name_snapshot: row.coupon_name_snapshot,
    store_id: row.store_id,
    store_name_snapshot: row.store_name_snapshot,
    time_slot_id: row.time_slot_id,
    time_slot_label_snapshot: row.time_slot_label_snapshot,
    booking_date: row.booking_date,
    start_time: bookingStart(row),
    duration_minutes: row.duration_snapshot,
    scheduled_at: scheduledAt(row),
    status: row.status,
    status_label: row.status_label,
    contact_phone: row.contact_phone,
    note: row.note,
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

function loadOrder(db, orderId) {
  const order = findOrderByIdForAdmin(db, orderId)
  if (!order) {
    throw new AppError(404, 40400, 'order not found')
  }

  return order
}

function loadBooking(db, bookingId) {
  const booking = findBookingByIdForAdmin(db, bookingId)
  if (!booking) {
    throw new AppError(404, 40400, 'booking not found')
  }

  return booking
}

export function getAdminOrders(db, query = {}) {
  const status = typeof query.status === 'string' ? query.status.trim() : ''
  return orderSummaries(db, listOrders(db, { status }), { admin: true })
}

export function getAdminOrderDetail(db, orderId) {
  return orderSummary(db, loadOrder(db, orderId), { admin: true })
}

function shipmentDetails(payload) {
  const carrier = requireString(payload.carrier, 'carrier')
  const tracking = requireString(payload.tracking_no, 'tracking_no')
  if (carrier.length > 40 || /[\r\n\t]/.test(carrier) || !/^[A-Za-z0-9][A-Za-z0-9-]{4,39}$/.test(tracking)) {
    throw new AppError(400, 40000, 'invalid shipment details')
  }
  return { carrier, tracking }
}

export function updateAdminOrderStatus(db, orderId, payload) {
  const status = requireEnum(payload?.status, ['pendingReceipt', 'readyForPickup', 'completed', 'cancelled'], 'status')
  const shipment = status === 'pendingReceipt' ? shipmentDetails(payload) : null

  const result = db.transaction(() => {
    const current = loadOrder(db, orderId)
    if (current.status === status) {
      if (shipment && (current.carrier !== shipment.carrier || current.tracking_no !== shipment.tracking)) {
        throw new AppError(409, 40900, 'shipment already recorded')
      }
      return orderSummary(db, current, { admin: true })
    }
    const pickup = pickupStates.includes(current.status)
    if (!pickup && (status === 'readyForPickup' || (current.status !== 'pendingShipment' &&
        !(current.status === 'pendingReceipt' && status === 'completed')))) {
      throw new AppError(409, 40900, 'order status cannot be changed')
    }
    if (status === 'cancelled') {
      cancelUserOrder(db, current.user_id, orderId, payload.expected_status)
    } else {
      const timestamp = now()
      if (pickup) {
        const mismatch = processPickup(db, current, status, payload.pickup_code, timestamp)
        if (mismatch) return mismatch
      } else if (shipment) recordShipment(db, orderId, shipment.carrier, shipment.tracking, timestamp)
      updateOrderStatus(db, {
        id: orderId, user_id: current.user_id, status,
        status_label: ORDER_STATUS_LABELS[status], updated_at: timestamp
      })
    }
    return getAdminOrderDetail(db, orderId)
  }).immediate()
  if (result instanceof AppError) throw result
  return result
}

export function getAdminBookings(db, query = {}) {
  const status = query.status?.trim()
  return listBookings(db, { status }).map(mapBooking)
}

export function getAdminBookingDetail(db, bookingId) {
  return mapBooking(loadBooking(db, bookingId))
}

export function updateAdminBookingStatus(db, bookingId, payload) {
  const targetStatus = requireEnum(payload.status, ['completed', 'cancelled'], 'status')
  return db.transaction(() => {
    const currentBooking = loadBooking(db, bookingId)

    if (currentBooking.status === targetStatus) {
      return mapBooking(currentBooking)
    }

    if (currentBooking.status !== 'pendingService') {
      throw new AppError(409, 40900, 'booking status cannot be changed')
    }

    checkConfirmation(payload.confirmation, {
      date: currentBooking.booking_date, slot: currentBooking.time_slot_id, start: bookingStart(currentBooking)
    }, '顾客已改期，请刷新后再次核对')
    updateBookingStatus(db, {
      id: bookingId,
      user_id: currentBooking.user_id,
      status: targetStatus,
      status_label: BOOKING_STATUS_LABELS[targetStatus],
      updated_at: now()
    })
    if (targetStatus === 'cancelled') {
      promoteWaitlist(db, currentBooking.store_id, currentBooking.booking_date, currentBooking.time_slot_id, new Date())
    }

    return getAdminBookingDetail(db, bookingId)
  }).immediate()
}
