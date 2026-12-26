export function loadSlotRange(db, storeId, first, last) {
  const bookings = db.prepare(`
    SELECT booking_date, time_slot_id, COUNT(*) AS used
    FROM bookings
    WHERE store_id=? AND booking_date BETWEEN ? AND ? AND status!='cancelled'
    GROUP BY booking_date, time_slot_id
  `).all(storeId, first, last)
  const overrides = db.prepare(`
    SELECT booking_date, time_slot_id, capacity FROM store_slot_limits
    WHERE store_id=? AND booking_date BETWEEN ? AND ?
  `).all(storeId, first, last)
  const key = row => row.booking_date + '/' + row.time_slot_id
  return {
    usedBySlot: new Map(bookings.map(row => [key(row), row.used])),
    limits: new Map(overrides.map(row => [key(row), row.capacity]))
  }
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
