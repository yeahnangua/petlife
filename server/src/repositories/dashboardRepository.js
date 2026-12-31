import { reportWindow } from '../utils/reportWindow.js'
import { getStoreDateTime } from '../utils/storeTime.js'
import { AppError } from '../utils/appError.js'
import { LOW_STOCK } from '../utils/inventory.js'

// Report by local creation date and current status. Payable totals aren't payment receipts.
export function getDashboardSummary(db, period = '7', end) {
  const today = getStoreDateTime().date
  if (!['7', '30'].includes(period)) throw new AppError(400, 40000, 'days must be 7 or 30')
  const days = Number(period)
  const current = reportWindow(end ?? today, days, today)
  const both = reportWindow(current.end, days * 2, today)
  return db.transaction(() => {
    const activity = dailyRows(db, both.first, both.next, both.start, both.end)
    const latest = db.prepare(`
      SELECT date(MAX(stamp), '+8 hours') FROM (
        SELECT MAX(created_at) AS stamp FROM orders WHERE created_at < @limitDate
        UNION ALL SELECT MAX(created_at) FROM bookings WHERE created_at < @limitDate
      )
    `).pluck().get({ limitDate: reportWindow(today, 1, today).next })
    return {
      counts: liveCounts(db), lowStockThreshold: LOW_STOCK, stock: stockWarnings(db),
      today, latest, activity: activity.slice(days), previous: activity.slice(0, days),
      leaders: leaders(db, current.first, current.next)
    }
  })()
}

function liveCounts(db) {
  return db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM orders WHERE status = 'pendingShipment') AS orders,
      (SELECT COUNT(*) FROM orders WHERE status = 'pendingReceipt') AS inTransit,
      (SELECT COUNT(*) FROM orders WHERE status = 'pendingPreparation') AS preparing,
      (SELECT COUNT(*) FROM orders WHERE status = 'readyForPickup') AS ready,
      (SELECT COUNT(*) FROM bookings WHERE status = 'pendingService') AS bookings,
      (SELECT COUNT(*) FROM support_threads WHERE status='waiting') AS support,
      (SELECT COUNT(*) FROM product_returns WHERE status IN ('requested','sent')) AS returns,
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
}

function dailyRows(db, first, next, start, end) {
  return db.prepare(`
    WITH RECURSIVE days(day) AS (
      SELECT @start UNION ALL SELECT date(day, '+1 day') FROM days WHERE day < @end
    ), daily_orders AS (
      SELECT date(o.created_at, '+8 hours') AS day, COUNT(*) AS total,
        SUM(o.status = 'cancelled') AS cancelled,
        SUM(o.status != 'cancelled' AND p.order_id IS NOT NULL) AS pickups,
        SUM(CASE WHEN o.status != 'cancelled' THEN o.discount_amount ELSE 0 END) AS discount,
        SUM(CASE WHEN o.status != 'cancelled' THEN o.shipping_fee ELSE 0 END) AS shipping,
        SUM(CASE WHEN o.status = 'cancelled' THEN 0
          WHEN o.subtotal_amount = 0 AND o.payable_amount = 0 AND o.discount_amount = 0 THEN o.total_amount
          ELSE o.payable_amount END) AS amount
      FROM orders o LEFT JOIN order_pickups p ON p.order_id=o.id
      WHERE o.created_at >= @first AND o.created_at < @next GROUP BY day
    ), daily_bookings AS (
      SELECT date(created_at, '+8 hours') AS day, COUNT(*) AS total,
        SUM(status = 'cancelled') AS cancelled,
        SUM(CASE WHEN status != 'cancelled' THEN discount_amount ELSE 0 END) AS discount,
        SUM(CASE WHEN status = 'cancelled' THEN 0
          WHEN subtotal_amount = 0 AND payable_amount = 0 AND discount_amount = 0 THEN service_price_snapshot
          ELSE payable_amount END) AS amount
      FROM bookings WHERE created_at >= @first AND created_at < @next GROUP BY day
    )
    SELECT days.day, COALESCE(o.total, 0) AS orders, COALESCE(b.total, 0) AS bookings,
           COALESCE(o.amount, 0) AS orderAmount, COALESCE(b.amount, 0) AS bookingAmount,
           COALESCE(o.cancelled, 0) AS cancelledOrders, COALESCE(b.cancelled, 0) AS cancelledBookings,
           COALESCE(o.discount, 0) AS orderDiscount, COALESCE(b.discount, 0) AS bookingDiscount,
           COALESCE(o.shipping, 0) AS shipping, COALESCE(o.pickups, 0) AS pickups
    FROM days LEFT JOIN daily_orders o USING(day) LEFT JOIN daily_bookings b USING(day)
    ORDER BY days.day
  `).all({ first, next, start, end })
}

// Group by stable catalog ids. A renamed item counts once and links to the
// current catalog. Quantities can be ranked without apportioning order coupons.
function leaders(db, first, next) {
  const products = db.prepare(`
    SELECT p.id, p.title, p.cover_url, p.status, SUM(i.quantity) AS units
    FROM orders o JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id
    WHERE o.created_at>=? AND o.created_at<? AND o.status!='cancelled'
    GROUP BY p.id ORDER BY units DESC, p.id LIMIT 5
  `).all(first, next)
  const services = db.prepare(`
    SELECT s.id, s.title, s.cover_url, s.status, COUNT(*) AS units
    FROM bookings b JOIN services s ON s.id=b.service_id
    WHERE b.created_at>=? AND b.created_at<? AND b.status!='cancelled'
    GROUP BY s.id ORDER BY units DESC, s.id LIMIT 5
  `).all(first, next)
  return { products, services }
}

function stockWarnings(db) {
  return db.prepare(`
    SELECT p.id, p.title, p.cover_url, p.stock,
      (p.stock=0 OR p.stock_status='soldOut') AS sold_out,
      (SELECT COUNT(*) FROM restock_watches w WHERE w.product_id=p.id) AS waiting
    FROM products p
    WHERE p.status='active' AND (p.stock<=? OR p.stock_status='soldOut')
    ORDER BY waiting DESC, sold_out DESC, p.stock, p.id LIMIT 5
  `).all(LOW_STOCK)
}
