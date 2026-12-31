import { AppError } from '../utils/appError.js'
import { findAnyProductById } from '../repositories/productRepository.js'
import { changeStock } from './inventory.js'

const reasons = ['商品破损', '商品与描述不符', '发错商品', '规格不合适', '其他']
const nextSteps = {
  requested: { staff: ['approved', 'rejected'], customer: ['withdrawn'] },
  approved: { customer: ['sent', 'withdrawn'] },
  sent: { staff: ['received'] }
}
const missing = () => new AppError(404, 40400, '未找到退货记录或订单商品')
const changed = () => new AppError(409, 40900, '退货进度已变化，请刷新后核对')
const invalid = message => new AppError(400, 40000, message)
const itemFields = `orders.order_no, orders.id AS order_id, item.id AS item_id,
  item.product_title_snapshot AS title, item.product_cover_snapshot AS cover,
  item.spec_label_snapshot AS spec, item.quantity AS purchased`
const joins = `FROM product_returns ticket JOIN order_items item ON item.id=ticket.item_id
  JOIN orders ON orders.id=item.order_id`
const summary = `ticket.id, ticket.quantity, ticket.status, ticket.updated_at, ${itemFields}`

function noteText(value = '', required = false) {
  if (typeof value !== 'string' || value.length > 500 || (required && !value.trim())) {
    throw invalid('请填写处理说明，最多 500 字')
  }
  return value.trim()
}

export function returnItem(db, user, itemId) {
  const item = db.prepare(`SELECT ${itemFields}, orders.status FROM order_items item
    JOIN orders ON orders.id=item.order_id WHERE item.id=? AND orders.user_id=?`).get(itemId, user)
  if (!item) throw missing()
  if (item.status !== 'completed') throw new AppError(409, 40900, '请在订单完成后申请退货')
  const history = db.prepare(`SELECT id, status, quantity FROM product_returns WHERE item_id=? ORDER BY id DESC`).all(itemId)
  const taken = history.reduce((sum, row) => sum + (row.status === 'received' ? row.quantity : 0), 0)
  const active = history.find(row => nextSteps[row.status])
  return { ...item, reasons, history, previous: history[0]?.id ?? 0, available: active ? 0 : item.purchased - taken, active: active?.id }
}

export function returnDetail(db, actor, id) {
  const row = db.prepare(`SELECT ${summary}, ticket.reason, ticket.revision, ticket.restocked
    ${joins} WHERE ticket.id=? ${actor.staff ? '' : 'AND orders.user_id=?'}`)
    .get(...(actor.staff ? [id] : [id, actor.user]))
  if (!row) throw missing()
  const events = db.prepare(`SELECT status, note, created_at FROM return_events
    WHERE return_id=? ORDER BY revision`).all(row.id)
  const actions = nextSteps[row.status]?.[actor.staff ? 'staff' : 'customer'] ?? []
  if (!actor.staff) delete row.restocked
  return { ...row, actions, events }
}

export function listReturns(db, actor, { filter = 'all', page = '1', q = '' }) {
  if (!['all', 'mine', 'other', 'closed'].includes(filter) || typeof page !== 'string' ||
      !/^[1-9]\d{0,7}$/.test(page) || typeof q !== 'string' || q.length > 80) throw invalid('请检查筛选条件')
  const params = { search: q.trim() }
  if (!actor.staff) params.user = actor.user
  const source = `${joins} WHERE ${actor.staff ? '' : 'orders.user_id=@user AND '}
    (instr(lower(orders.order_no), lower(@search)) OR instr(lower(item.product_title_snapshot), lower(@search)))`
  const staff = "ticket.status IN ('requested','sent')"
  const customer = "ticket.status='approved'"
  const groups = { all: '1', mine: actor.staff ? staff : customer, other: actor.staff ? customer : staff,
    closed: "ticket.status IN ('withdrawn','rejected','received')" }
  const counts = db.prepare(`SELECT COUNT(*) AS 'all', COUNT(*) FILTER (WHERE ${groups.mine}) AS mine,
    COUNT(*) FILTER (WHERE ${groups.other}) AS other, COUNT(*) FILTER (WHERE ${groups.closed}) AS closed ${source}`).get(params)
  const limit = 12
  const pages = Math.max(1, Math.ceil(counts[filter] / limit))
  const current = Math.min(pages, Number(page))
  const list = db.prepare(`SELECT ${summary} ${source} AND ${groups[filter]}
    ORDER BY ticket.updated_at DESC, ticket.id DESC LIMIT @limit OFFSET @offset`)
    .all({ ...params, limit, offset: (current - 1) * limit })
  return { counts, list, page: current, pages }
}

function record(db, id, revision, status, note) {
  db.prepare('INSERT INTO return_events(return_id, revision, status, note) VALUES(?,?,?,?)')
    .run(id, revision, status, note)
}

export function applyReturn(db, user, itemId, body) {
  const { quantity, reason, previous, note } = body ?? {}
  if (!reasons.includes(reason) || !Number.isSafeInteger(quantity) || quantity < 1) {
    throw invalid('请选择退货原因和件数')
  }
  return db.transaction(() => {
    const item = returnItem(db, user, itemId)
    if (previous !== item.previous || item.active) throw changed()
    if (quantity > item.available) throw invalid('退货件数超过可退数量')
    const id = db.prepare(`INSERT INTO product_returns(item_id, quantity, reason, status)
      VALUES (?, ?, ?, 'requested')`).run(itemId, quantity, reason).lastInsertRowid
    record(db, id, 1, 'requested', noteText(note, reason === '其他'))
    return returnDetail(db, { user }, id)
  }).immediate()
}

export function updateReturn(db, actor, id, body) {
  const { action, revision, note, restocked = 0 } = body ?? {}
  return db.transaction(() => {
    const ticket = returnDetail(db, actor, id)
    if (revision !== ticket.revision || !ticket.actions.includes(action)) throw changed()
    const message = noteText(note, action !== 'withdrawn')
    if (!Number.isSafeInteger(restocked) || restocked < 0 || restocked > ticket.quantity ||
        (action !== 'received' && restocked !== 0)) throw invalid('请核对可重新入库的件数')
    if (restocked) {
      const item = db.prepare('SELECT product_id FROM order_items WHERE id=?').get(ticket.item_id)
      const product = findAnyProductById(db, item.product_id)
      if (!Number.isSafeInteger(product.stock + restocked)) throw invalid('库存数量超出范围')
      changeStock(db, product, product.stock + restocked, 'receive', { note: '退货入库 · R' + ticket.id + ' · ' + ticket.order_no })
    }
    db.prepare(`UPDATE product_returns SET status=?, revision=revision+1, restocked=?, updated_at=CURRENT_TIMESTAMP
      WHERE id=?`).run(action, restocked, ticket.id)
    record(db, ticket.id, revision + 1, action, message)
    if (actor.staff) {
      db.prepare(`INSERT INTO inbox(user_id, event, source, summary)
        SELECT user_id, ?, ?, ? FROM orders WHERE id=?`)
        .run('return.' + action, String(ticket.id), '退货单 R' + ticket.id + ' · ' + ticket.order_no, ticket.order_id)
    }
    return returnDetail(db, actor, ticket.id)
  }).immediate()
}
