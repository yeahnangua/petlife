import { getStoreDateTime, toStoreUtcStamp } from '../utils/storeTime.js'

// Public and staff views read the same counters with a fixed number of range queries.
function readRanges(db, first, last, storeId, now = new Date()) {
  const scope = storeId === undefined ? '' : 'store_id = @storeId AND '
  const params = { first, last, storeId }
  const stamp = toStoreUtcStamp(now)
  const bookings = db.prepare(`
    SELECT store_id, booking_date, time_slot_id, COUNT(*) AS used
    FROM bookings
    WHERE ${scope}booking_date BETWEEN @first AND @last AND status!='cancelled'
    GROUP BY booking_date, store_id, time_slot_id
  `).all(params)
  const overrides = db.prepare(`
    SELECT store_id, booking_date, time_slot_id, capacity FROM store_slot_limits
    WHERE ${scope}booking_date BETWEEN @first AND @last
  `).all(params)
  const offers = db.prepare(`
    SELECT store_id, booking_date, time_slot_id, COUNT(*) AS held
    FROM booking_waitlist
    WHERE ${scope}booking_date BETWEEN @first AND @last AND status='offered' AND expires_at > @stamp
    GROUP BY booking_date, store_id, time_slot_id
  `).all({ ...params, stamp })
  const queue = db.prepare(`
    SELECT store_id, booking_date, time_slot_id, COUNT(*) AS waiting
    FROM booking_waitlist
    WHERE ${scope}booking_date BETWEEN @first AND @last AND status='waiting'
    GROUP BY booking_date, store_id, time_slot_id
  `).all(params)
  const ranges = new Map()
  function range(id) {
    if (!ranges.has(id)) {
      ranges.set(id, {
        usedBySlot: new Map(),
        limits: new Map(),
        heldBySlot: new Map(),
        waitingBySlot: new Map()
      })
    }
    return ranges.get(id)
  }
  const key = row => row.booking_date + '/' + row.time_slot_id
  for (const row of bookings) range(row.store_id).usedBySlot.set(key(row), row.used)
  for (const row of overrides) range(row.store_id).limits.set(key(row), row.capacity)
  for (const row of offers) range(row.store_id).heldBySlot.set(key(row), row.held)
  for (const row of queue) range(row.store_id).waitingBySlot.set(key(row), row.waiting)
  return range
}

export function loadSlotRange(db, storeId, first, last, now = new Date()) {
  return readRanges(db, first, last, storeId, now)(storeId)
}

export function storeRanges(db, first, last, now = new Date()) {
  return readRanges(db, first, last, undefined, now)
}

export function scheduleRevisions(db, storeId, first, last, selected) {
  const rows = db.prepare(
    `SELECT booking_date, time_slot_id, revision FROM store_slot_revisions
      WHERE store_id = ? AND (booking_date BETWEEN ? AND ? OR booking_date = ?)`
  ).all(storeId, first, last, selected)
  return new Map(rows.map(row => [row.booking_date + '/' + row.time_slot_id, row.revision]))
}

function buildBookingFilters(filters = {}) {
  const clauses = ['1 = 1']
  const params = {}

  if (filters.status) {
    clauses.push('status = @status')
    params.status = filters.status
  }

  return { clauses, params }
}

export function createBooking(db, booking) {
  db.prepare(
    `
      INSERT INTO bookings (
        id,
        booking_no,
        user_id,
        pet_id,
        pet_name_snapshot,
        pet_type_snapshot,
        service_id,
        service_title_snapshot,
        service_cover_snapshot,
        service_price_snapshot,
        subtotal_amount,
        discount_amount,
        payable_amount,
        coupon_id,
        coupon_name_snapshot,
        store_id,
        store_name_snapshot,
        time_slot_id,
        time_slot_label_snapshot,
        start_snapshot,
        duration_snapshot,
        booking_date,
        status,
        status_label,
        contact_phone,
        note,
        created_at,
        updated_at
      ) VALUES (
        @id,
        @booking_no,
        @user_id,
        @pet_id,
        @pet_name_snapshot,
        @pet_type_snapshot,
        @service_id,
        @service_title_snapshot,
        @service_cover_snapshot,
        @service_price_snapshot,
        @subtotal_amount,
        @discount_amount,
        @payable_amount,
        @coupon_id,
        @coupon_name_snapshot,
        @store_id,
        @store_name_snapshot,
        @time_slot_id,
        @time_slot_label_snapshot,
        @start_snapshot,
        @duration_snapshot,
        @booking_date,
        @status,
        @status_label,
        @contact_phone,
        @note,
        @created_at,
        @updated_at
      )
    `
  ).run(booking)
}

export function listBookingsByUserId(db, userId) {
  return db
    .prepare(
      `
        SELECT *
        FROM bookings
        WHERE user_id = ?
        ORDER BY created_at DESC, id DESC
      `
    )
    .all(userId)
}

export function listBookings(db, filters = {}) {
  const { clauses, params } = buildBookingFilters(filters)

  return db
    .prepare(
      `
        SELECT *
        FROM bookings
        WHERE ${clauses.join(' AND ')}
        ORDER BY created_at DESC, id DESC
      `
    )
    .all(params)
}

export function findBookingById(db, userId, bookingId) {
  return db
    .prepare(
      `
        SELECT *
        FROM bookings
        WHERE user_id = ? AND id = ?
        LIMIT 1
      `
    )
    .get(userId, bookingId)
}

export function findBookingByIdForAdmin(db, bookingId) {
  return db
    .prepare(
      `
        SELECT *
        FROM bookings
        WHERE id = ?
        LIMIT 1
      `
    )
    .get(bookingId)
}

export function updateBookingStatus(db, booking) {
  db.prepare(
    `
      UPDATE bookings
      SET
        status = @status,
        status_label = @status_label,
        updated_at = @updated_at
      WHERE id = @id AND user_id = @user_id
    `
  ).run(booking)
}

export function countBookingsByServiceId(db, serviceId) {
  return db.prepare('SELECT COUNT(*) AS count FROM bookings WHERE service_id = ?').get(serviceId).count
}

export function countBookingsByStoreId(db, storeId) {
  return db.prepare('SELECT COUNT(*) AS count FROM bookings WHERE store_id = ?').get(storeId).count
}

export function countBookingsByTimeSlotId(db, timeSlotId) {
  return db
    .prepare('SELECT COUNT(*) AS count FROM bookings WHERE time_slot_id = ?')
    .get(timeSlotId).count
}

// Only sessions without a branch override inherit the new default. Include
// future dates beyond the calendar's seven-day window.
export function findCapacityConflict(db, slot, now) {
  const { date, time } = getStoreDateTime(now)
  return db.prepare(`
    WITH occupied AS (
      SELECT store_id, booking_date, 0 AS held FROM bookings
      WHERE time_slot_id=@id AND booking_date>=@date AND status!='cancelled'
      UNION ALL
      SELECT store_id, booking_date, 1 AS held FROM booking_waitlist
      WHERE time_slot_id=@id AND booking_date>=@date AND status='offered' AND expires_at>@stamp
    )
    SELECT s.name, o.booking_date, COUNT(*) AS total, SUM(o.held) AS held
    FROM occupied o JOIN stores s ON s.id=o.store_id
    LEFT JOIN store_slot_limits l ON l.store_id=o.store_id AND l.booking_date=o.booking_date AND l.time_slot_id=@id
    WHERE l.time_slot_id IS NULL AND (o.booking_date>@date OR @start>@time)
    GROUP BY o.store_id, o.booking_date
    HAVING COUNT(*)>@capacity
    ORDER BY total DESC, o.booking_date, o.store_id LIMIT 1
  `).get({ id: slot.id, capacity: slot.capacity, start: slot.start_time, date, time: time.slice(0, 5), stamp: toStoreUtcStamp(now) })
}

export function hasWaitlistAtStore(db, storeId) {
  return Boolean(db.prepare('SELECT 1 FROM booking_waitlist WHERE store_id = ? LIMIT 1').get(storeId))
}

export function hasWaitlistAtTimeSlot(db, timeSlotId) {
  return Boolean(db.prepare('SELECT 1 FROM booking_waitlist WHERE time_slot_id = ? LIMIT 1').get(timeSlotId))
}

export function hasWaitlistForService(db, serviceId) {
  return Boolean(db.prepare('SELECT 1 FROM booking_waitlist WHERE service_id = ? LIMIT 1').get(serviceId))
}

export function findBookingRequest(db, userId, requestId) {
  return db.prepare('SELECT booking_id FROM booking_requests WHERE user_id = ? AND request_id = ?')
    .get(userId, requestId)
}

export function saveBookingRequest(db, userId, requestId, bookingId) {
  db.prepare('INSERT INTO booking_requests (user_id, request_id, booking_id) VALUES (?, ?, ?)')
    .run(userId, requestId, bookingId)
}

export function moveBooking(db, booking, date, slot, timestamp) {
  db.prepare(`UPDATE bookings SET booking_date = ?, time_slot_id = ?, time_slot_label_snapshot = ?,
      start_snapshot = ?, updated_at = ?
    WHERE user_id = ? AND id = ? AND status = 'pendingService'`)
    .run(date, slot.id, slot.label, slot.start_time, timestamp, booking.user_id, booking.id)
}
