import { AppError } from '../utils/appError.js'
import { LOW_STOCK } from '../utils/inventory.js'

// Report by local creation date and current status. Payable totals aren't payment receipts.
export function getDashboardSummary(db, period = '7') {
  if (!['7', '30'].includes(period)) throw new AppError(400, 40000, 'days must be 7 or 30')
  const counts = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM orders WHERE status = 'pendingShipment') AS orders,
      (SELECT COUNT(*) FROM orders WHERE status = 'pendingReceipt') AS inTransit,
      (SELECT COUNT(*) FROM orders WHERE status = 'pendingPreparation') AS preparing,
      (SELECT COUNT(*) FROM orders WHERE status = 'readyForPickup') AS ready,
      (SELECT COUNT(*) FROM bookings WHERE status = 'pendingService') AS bookings,
      (SELECT COUNT(*) FROM support_threads WHERE status='waiting') AS support,
      (SELECT COUNT(*) FROM reviews WHERE status='pending') AS reviews,
      (SELECT COUNT(*) FROM categories) AS categories,
      (SELECT COUNT(*) FROM products) AS products,
      (SELECT COUNT(*) FROM services) AS services,
      (SELECT COUNT(*) FROM stores) AS stores,
      (SELECT COUNT(*) FROM products WHERE status = 'active'
        AND (stock = 0 OR stock_status = 'soldOut')) AS soldOut,
      (SELECT COUNT(*) FROM products WHERE status = 'active'
        AND stock BETWEEN 1 AND ? AND stock_status = 'inStock') AS lowStock
  `).get(LOW_STOCK)

  // UTC boundaries are calculated once so the created_at indexes can serve both scans.
  const activity = db.prepare(`
    WITH RECURSIVE bounds(first, next) AS (
      SELECT datetime('now', '+8 hours', 'start of day', @offset, '-8 hours'),
             datetime('now', '+8 hours', 'start of day', '+1 day', '-8 hours')
    ), days(day) AS (
      SELECT date(first, '+8 hours') FROM bounds
      UNION ALL SELECT date(day, '+1 day') FROM days WHERE day < date('now', '+8 hours')
    ), daily_orders AS (
      SELECT date(created_at, '+8 hours') AS day, COUNT(*) AS total,
        SUM(status = 'cancelled') AS cancelled,
        SUM(CASE WHEN status = 'cancelled' THEN 0
          WHEN subtotal_amount = 0 AND payable_amount = 0 AND discount_amount = 0 THEN total_amount
          ELSE payable_amount END) AS amount
      FROM bounds JOIN orders ON created_at >= first AND created_at < next
      GROUP BY day
    ), daily_bookings AS (
      SELECT date(created_at, '+8 hours') AS day, COUNT(*) AS total,
        SUM(status = 'cancelled') AS cancelled,
        SUM(CASE WHEN status = 'cancelled' THEN 0
          WHEN subtotal_amount = 0 AND payable_amount = 0 AND discount_amount = 0 THEN service_price_snapshot
          ELSE payable_amount END) AS amount
      FROM bounds JOIN bookings ON created_at >= first AND created_at < next
      GROUP BY day
    )
    SELECT days.day, COALESCE(o.total, 0) AS orders, COALESCE(b.total, 0) AS bookings,
           COALESCE(o.amount, 0) AS orderAmount, COALESCE(b.amount, 0) AS bookingAmount,
           COALESCE(o.cancelled, 0) AS cancelledOrders, COALESCE(b.cancelled, 0) AS cancelledBookings
    FROM days LEFT JOIN daily_orders o USING(day) LEFT JOIN daily_bookings b USING(day)
    ORDER BY days.day
  `).all({ offset: (1 - Number(period)) + ' days' })
  return { counts, activity, lowStockThreshold: LOW_STOCK }
}
