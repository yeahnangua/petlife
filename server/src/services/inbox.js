import { careSummary } from './petCare.js'
import { AppError } from '../utils/appError.js'
import { presentWaitlistNotices, reconcileWaitlist } from './bookingWaitlist.js'

const pageSize = 20

function positiveId(value) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new AppError(400, 40000, '消息编号无效')
  }
  return value
}

export function inboxSummary(db, user) {
  const now = new Date()
  const hasQueue = db.prepare(`SELECT 1 FROM booking_waitlist WHERE user_id=?
    AND status IN ('offered','waiting') LIMIT 1`).get(user)
  if (hasQueue) reconcileWaitlist(db, now)
  const seats = hasQueue && db.prepare(`SELECT COUNT(*) AS count, MIN(expires_at) AS deadline
    FROM booking_waitlist WHERE user_id=? AND status='offered'`).get(user)
  const returns = db.prepare(`SELECT COUNT(*) AS count, MIN(ticket.id) AS id FROM product_returns ticket
    JOIN order_items item ON item.id=ticket.item_id JOIN orders ON orders.id=item.order_id
    WHERE orders.user_id=? AND ticket.status='approved'`).get(user)
  const care = careSummary(db, user)
  const messages = db.prepare(`SELECT COUNT(*) AS unread, COALESCE(MAX(id),0) AS latest
    FROM inbox WHERE user_id=? AND read_at IS NULL`).get(user)
  return {
    ...messages, care_due: care.overdue + care.today,
    tasks: {
      server_time: now.getTime(),
      seats: seats?.count ? seats : null,
      returns: returns.count ? returns : null
    }
  }
}

export function listInbox(db, user, { before, filter = 'all' }) {
  if (!['all', 'unread'].includes(filter)) throw new AppError(400, 40000, '请选择消息类型')
  const params = { user, limit: pageSize + 1 }
  if (before !== undefined) {
    if (typeof before !== 'string' || !/^\d+$/.test(before)) throw new AppError(400, 40000, '消息编号无效')
    params.before = positiveId(Number(before))
  }
  return db.transaction(() => {
    const summary = inboxSummary(db, user)
    const list = db.prepare(`SELECT id, event, source, summary, created_at, read_at FROM inbox
      WHERE user_id=@user ${filter === 'unread' ? 'AND read_at IS NULL' : ''}
      ${params.before ? 'AND id<@before' : ''} ORDER BY id DESC LIMIT @limit`).all(params)
    const more = list.length > pageSize
    if (more) list.pop()
    presentWaitlistNotices(db, user, list)
    return { ...summary, list, before: more ? list.at(-1).id : null }
  })()
}

export function readInbox(db, user, { id, through } = {}) {
  if ((id === undefined) === (through === undefined)) throw new AppError(400, 40000, '请指定消息或已读范围')
  const key = positiveId(id === undefined ? through : id)
  return db.transaction(() => {
    if (!db.prepare('SELECT 1 FROM inbox WHERE id=? AND user_id=?').get(key, user)) {
      throw new AppError(404, 40400, '找不到消息')
    }
    db.prepare(`UPDATE inbox SET read_at=CURRENT_TIMESTAMP WHERE user_id=? AND read_at IS NULL
      AND id ${id === undefined ? '<=' : '='} ?`).run(user, key)
    return inboxSummary(db, user)
  }).immediate()
}

export function watchList(db, user) {
  const list = db.prepare(`SELECT p.id,p.title,p.cover_url,p.status='active' AS visible,w.created_at
    FROM restock_watches w JOIN products p ON p.id=w.product_id WHERE w.user_id=?
    ORDER BY w.created_at DESC, w.product_id`).all(user)
  return { list }
}

export function watchStatus(db, user, id) {
  return { watching: !!db.prepare('SELECT 1 FROM restock_watches WHERE user_id=? AND product_id=?').get(user, id) }
}

export function watchStock(db, user, id, enabled) {
  return db.transaction(() => {
    if (enabled) {
      const item = db.prepare("SELECT stock, stock_status FROM products WHERE id=? AND status='active'").get(id)
      if (!item) throw new AppError(404, 40400, '商品已下架')
      if (item.stock > 0 && item.stock_status !== 'soldOut') throw new AppError(409, 40900, '已经到货，请刷新商品页')
      db.prepare('INSERT OR IGNORE INTO restock_watches(user_id,product_id) VALUES(?,?)').run(user, id)
    } else {
      db.prepare('DELETE FROM restock_watches WHERE user_id=? AND product_id=?').run(user, id)
    }
    return { watching: enabled }
  }).immediate()
}
