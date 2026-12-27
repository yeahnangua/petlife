// Both views read the same counters. A single pair of range queries serves
// the cross-store calendar, regardless of the number of branches.
function readRanges(db, first, last, storeId) {
  const scope = storeId === undefined ? '' : 'store_id = @storeId AND '
  const params = { first, last, storeId }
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
  const ranges = new Map()
  function range(id) {
    if (!ranges.has(id)) ranges.set(id, { usedBySlot: new Map(), limits: new Map() })
    return ranges.get(id)
  }
  const key = row => row.booking_date + '/' + row.time_slot_id
  for (const row of bookings) range(row.store_id).usedBySlot.set(key(row), row.used)
  for (const row of overrides) range(row.store_id).limits.set(key(row), row.capacity)
  return range
}

export function loadSlotRange(db, storeId, first, last) {
  return readRanges(db, first, last, storeId)(storeId)
}

export function storeRanges(db, first, last) {
  return readRanges(db, first, last)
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
