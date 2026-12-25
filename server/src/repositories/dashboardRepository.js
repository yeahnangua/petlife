// Only return aggregates. The dashboard does not need customer or address records.
export function getDashboardSummary(db) {
  const counts = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM orders WHERE status = 'pendingShipment') AS orders,
      (SELECT COUNT(*) FROM bookings WHERE status = 'pendingService') AS bookings,
      (SELECT COUNT(*) FROM categories) AS categories,
      (SELECT COUNT(*) FROM products) AS products,
      (SELECT COUNT(*) FROM services) AS services,
      (SELECT COUNT(*) FROM stores) AS stores,
      (SELECT COUNT(*) FROM products WHERE status = 'active'
        AND (stock = 0 OR stock_status = 'soldOut')) AS soldOut
  `).get()

  // created_at is recorded in UTC. Report calendar days in the store's time zone.
  const activity = db.prepare(`
    WITH RECURSIVE days(day) AS (
      SELECT date('now', '+8 hours', '-6 days')
      UNION ALL SELECT date(day, '+1 day') FROM days WHERE day < date('now', '+8 hours')
    ), daily_orders AS (
      SELECT date(created_at, '+8 hours') AS day, COUNT(*) AS total
      FROM orders WHERE created_at >= datetime('now', '+8 hours', 'start of day', '-6 days', '-8 hours')
      GROUP BY day
    ), daily_bookings AS (
      SELECT date(created_at, '+8 hours') AS day, COUNT(*) AS total
      FROM bookings WHERE created_at >= datetime('now', '+8 hours', 'start of day', '-6 days', '-8 hours')
      GROUP BY day
    )
    SELECT days.day, COALESCE(daily_orders.total, 0) AS orders,
           COALESCE(daily_bookings.total, 0) AS bookings
    FROM days LEFT JOIN daily_orders USING(day) LEFT JOIN daily_bookings USING(day)
    ORDER BY days.day
  `).all()
  return { counts, activity }
}
