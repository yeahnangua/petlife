import { randomUUID } from 'node:crypto'
import { AppError } from '../utils/appError.js'
import { requireEnum } from '../utils/validators.js'

const statuses = ['pending', 'published', 'hidden']
const ownerFields = 'id, stars, content, status, response, revision, updated_at'
const conflict = () => new AppError(409, 40900, '评价已更新，请刷新后重试')

function message(text, min = 0) {
  if (typeof text !== 'string' || text.trim().length < min || text.trim().length > 300) {
    throw new AppError(400, 40000, '请检查内容，最多可填 300 个字符')
  }
  return text.trim()
}

function pageNumber(page = '1') {
  if (!/^[1-9]\d{0,5}$/.test(String(page))) throw new AppError(400, 40000, '页码无效')
  return Number(page)
}

// Only called after loading the authenticated customer's own record.
export function withOrderReviews(db, order) {
  if (order.status !== 'completed') return order
  const rows = db.prepare(`SELECT order_item_id, ${ownerFields} FROM reviews
    WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)`).all(order.id)
  const byItem = new Map(rows.map(row => [row.order_item_id, row]))
  for (const item of order.items) item.review = byItem.get(item.id) || null
  return order
}

export function withBookingReview(db, booking) {
  if (booking.status === 'completed') {
    booking.review = db.prepare(`SELECT ${ownerFields} FROM reviews WHERE booking_id = ?`).get(booking.id) || null
  }
  return booking
}

export function saveReview(db, userId, kind, id, body = {}, remove = false) {
  requireEnum(kind, ['product', 'service'], 'kind')
  const product = kind === 'product'
  const column = product ? 'order_item_id' : 'booking_id'
  return db.transaction(() => {
    const source = db.prepare(product
      ? `SELECT i.product_id AS target, o.status FROM order_items i JOIN orders o ON o.id=i.order_id
          WHERE i.id=? AND o.user_id=?`
      : 'SELECT service_id AS target, status FROM bookings WHERE id=? AND user_id=?').get(id, userId)
    if (!source) throw new AppError(404, 40400, '未找到消费记录')
    if (source.status !== 'completed') throw new AppError(409, 40900, '完成订单或服务后才能评价')
    const lookup = db.prepare(`SELECT ${ownerFields} FROM reviews WHERE ${column}=?`)
    const current = lookup.get(id)
    if (current ? current.id !== body.id || body.revision !== current.revision : body.id || body.revision) throw conflict()
    if (remove) {
      if (current) db.prepare('DELETE FROM reviews WHERE id=?').run(current.id)
      return null
    }
    if (!Number.isInteger(body.stars) || body.stars < 1 || body.stars > 5) {
      throw new AppError(400, 40000, '请选择 1 到 5 星')
    }
    const content = message(body.content, 1)
    if (current) {
      if (current.content === content && current.stars === body.stars) return current
      db.prepare(`UPDATE reviews SET stars=?, content=?, status='pending', response='',
        revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(body.stars, content, current.id)
    } else {
      db.prepare(`INSERT INTO reviews(id, ${column}, ${kind}_id, stars, content)
        VALUES(?, ?, ?, ?, ?)`).run(randomUUID(), id, source.target, body.stars, content)
    }
    return lookup.get(id)
  }).immediate()
}

export function publicReviews(db, kind, id, page) {
  requireEnum(kind, ['product', 'service'], 'kind')
  const number = pageNumber(page)
  const table = kind === 'product' ? 'products' : 'services'
  const list = db.prepare(`SELECT stars, content, response, updated_at FROM reviews
    WHERE ${kind}_id=? AND status='published'
      AND EXISTS (SELECT 1 FROM ${table} WHERE id=? AND status='active')
    ORDER BY updated_at DESC, id DESC LIMIT 4 OFFSET ?`).all(id, id, (number - 1) * 3)
  return { list: list.slice(0, 3), more: list.length > 3, page: number }
}

export function reviewQueue(db, { status = 'pending', page }) {
  requireEnum(status, statuses, 'status')
  const number = pageNumber(page)
  const counts = Object.fromEntries(db.prepare('SELECT status, count(*) AS n FROM reviews GROUP BY status')
    .all().map(row => [row.status, row.n]))
  const list = db.prepare(`SELECT r.id, r.stars, r.content, r.status, r.response, r.revision, r.updated_at,
      CASE WHEN r.product_id IS NULL THEN 'service' ELSE 'product' END AS kind,
      COALESCE(p.title, s.title) AS title
    FROM reviews r LEFT JOIN products p ON p.id=r.product_id LEFT JOIN services s ON s.id=r.service_id
    WHERE r.status=? ORDER BY r.updated_at DESC, r.id DESC LIMIT 12 OFFSET ?`).all(status, (number - 1) * 12)
  return { list, counts, page: number, more: number * 12 < counts[status] }
}

export function moderate(db, id, body = {}) {
  const status = requireEnum(body.status, ['published', 'hidden'], 'status')
  const response = message(body.response ?? '', status === 'hidden' ? 1 : 0)
  if (!Number.isSafeInteger(body.revision)) throw conflict()
  const result = db.prepare(`UPDATE reviews SET status=?, response=?, revision=revision+1
     WHERE id=? AND revision=?`).run(status, response, id, body.revision)
  if (!result.changes) throw conflict()
}
