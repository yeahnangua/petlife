export function findUserById(db, userId) {
  return db
    .prepare(
      `
        SELECT id, nickname, phone, avatar_url, member_level, points, profile_revision, created_at, updated_at
        FROM users
        WHERE id = ?
        LIMIT 1
      `
    )
    .get(userId)
}

export function createUser(db, user) {
  return db
    .prepare(
      `
        INSERT INTO users (
          id,
          nickname,
          phone,
          avatar_url,
          member_level,
          points,
          created_at,
          updated_at
        )
        VALUES (
          @id,
          @nickname,
          @phone,
          @avatar_url,
          @member_level,
          @points,
          @created_at,
          @updated_at
        )
      `
    )
    .run(user)
}

export function updateUser(db, user) {
  return db
    .prepare(
      `
        UPDATE users
        SET profile_revision = profile_revision + 1,
            nickname = @nickname,
            phone = @phone,
            avatar_url = @avatar_url,
            updated_at = @updated_at
        WHERE id = @id
      `
    )
    .run(user)
}

// Only completed sales contribute to savings. Never recalculate an old
// member discount from current catalog prices or count a cancelled purchase.
export function memberActivity(db, userId) {
  const orders = db.prepare(`
    SELECT COUNT(*) AS order_count,
      COUNT(*) FILTER (WHERE status='pendingShipment') AS pending_shipment,
      COUNT(*) FILTER (WHERE status='pendingReceipt') AS pending_receipt,
      COUNT(*) FILTER (WHERE status='pendingPreparation') AS pending_preparation,
      COUNT(*) FILTER (WHERE status='readyForPickup') AS ready_for_pickup,
      COALESCE(SUM(discount_amount) FILTER (WHERE status='completed'), 0) AS product_savings
    FROM orders WHERE user_id=? AND status!='cancelled'
  `).get(userId)
  const visits = db.prepare(`
    SELECT COUNT(*) AS service_count,
      COUNT(*) FILTER (WHERE status='pendingService') AS pending_service,
      COALESCE(SUM(discount_amount) FILTER (WHERE status='completed'), 0) AS service_savings
    FROM bookings WHERE user_id=? AND status!='cancelled'
  `).get(userId)
  const savings = db.prepare(`
    SELECT 'product' AS kind, id, order_no AS number, coupon_name_snapshot AS name,
      discount_amount AS amount, updated_at AS time
    FROM orders WHERE user_id=@userId AND status='completed' AND discount_amount>0
    UNION ALL
    SELECT 'service', id, booking_no, coupon_name_snapshot, discount_amount, updated_at
    FROM bookings WHERE user_id=@userId AND status='completed' AND discount_amount>0
    ORDER BY time DESC, id DESC LIMIT 5
  `).all({ userId })
  const nextVisit = visits.pending_service ? db.prepare(`
    SELECT id, service_title_snapshot AS title, booking_date AS date, start_snapshot, time_slot_label_snapshot,
           store_name_snapshot AS store, pet_name_snapshot AS pet
    FROM bookings WHERE user_id=? AND status='pendingService'
    ORDER BY booking_date, COALESCE(NULLIF(start_snapshot,''), time_slot_label_snapshot), id LIMIT 1
  `).get(userId) : null
  const pickup = orders.ready_for_pickup ? db.prepare(`
    SELECT o.id, p.store_name AS store, p.business_hours AS hours
    FROM orders o JOIN order_pickups p ON o.id=p.order_id
    WHERE o.user_id=? AND o.status='readyForPickup' ORDER BY p.ready_at, o.id LIMIT 1
  `).get(userId) : null
  return {
    next_visit: nextVisit, ready_pickup: pickup,
    stats: { ...orders, ...visits, saved_amount: orders.product_savings + visits.service_savings },
    recent_savings: savings
  }
}
