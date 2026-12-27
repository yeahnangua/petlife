import { AppError } from '../utils/appError.js'
import { getStoreDateTime } from '../utils/storeTime.js'
import { reportWindow, shiftDay } from '../utils/reportWindow.js'
import { LOW_STOCK } from '../utils/inventory.js'
import { findAnyProductById } from '../repositories/productRepository.js'
import { changeStock } from './inventory.js'

const pageSize = 20
const statuses = {
  needed: 'suggested > 0',
  empty: 'stock = 0',
  waiting: 'waiting > 0',
  held: 'held = 1',
  all: '1 = 1'
}

// Count units of non-cancelled orders over full local days. Never use the
// merchandising "sold" label. A subscription is a demand signal, not a sale.
const plan = `
  WITH demand AS (
    SELECT i.product_id, SUM(i.quantity) AS units
    FROM orders o JOIN order_items i ON i.order_id=o.id
    WHERE o.created_at>=@first AND o.created_at<@next AND o.status!='cancelled'
    GROUP BY i.product_id
  ), catalog AS (
    SELECT p.id, p.title, p.cover_url, p.revision, p.stock, c.name AS category,
      (p.stock_status='soldOut' AND p.stock>0) AS held,
      COALESCE(d.units,0) AS units,
      (SELECT COUNT(*) FROM restock_watches w WHERE w.product_id=p.id) AS waiting
    FROM products p JOIN categories c ON c.id=p.category_id
    LEFT JOIN demand d ON d.product_id=p.id
    WHERE p.status='active' AND (@query='' OR instr(lower(p.title), lower(@query))>0
      OR instr(lower(p.id), lower(@query))>0 OR instr(lower(c.name), lower(@query))>0)
  ), targets AS (
    SELECT *, MAX(@floor, waiting, CAST((units * @days + 29) / 30 AS INTEGER)) AS target
    FROM catalog
  ), suggestions AS (
    SELECT *, CASE WHEN held THEN 0 ELSE MAX(0, target - stock) END AS suggested FROM targets
  )`

export function stockPlan(db, { days = '14', status = 'needed', page = '1', q = '' } = {}) {
  if (!['7', '14', '30'].includes(days) || typeof status !== 'string' || !Object.hasOwn(statuses, status)
    || typeof q !== 'string' || q.length > 100 || typeof page !== 'string' || !/^[1-9]\d{0,7}$/.test(page)) {
    throw new AppError(400, 40000, '请检查备货天数、筛选条件和页码')
  }
  const today = getStoreDateTime().date
  const { start, end, first, next } = reportWindow(shiftDay(today, -1), 30, today)
  const params = { first, next, days: Number(days), floor: LOW_STOCK + 1, query: q.trim() }
  return db.transaction(() => {
    const counts = db.prepare(plan + `
      SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE suggested>0) AS needed,
        COUNT(*) FILTER (WHERE stock=0) AS empty, COUNT(*) FILTER (WHERE waiting>0) AS waiting,
        COUNT(*) FILTER (WHERE held=1) AS held, COALESCE(SUM(suggested),0) AS units FROM suggestions
    `).get(params)
    const total = status === 'all' ? counts.total : counts[status]
    const totalPages = Math.max(1, Math.ceil(total / pageSize))
    const current = Math.min(Number(page), totalPages)
    const list = db.prepare(plan + `
      SELECT * FROM suggestions WHERE ${statuses[status]}
      ORDER BY held, (stock=0) DESC, waiting DESC, suggested DESC, stock, id
      LIMIT @limit OFFSET @offset
    `).all({ ...params, limit: pageSize, offset: (current - 1) * pageSize })
    return {
      start, end, floor: params.floor, days: params.days, counts, list,
      pagination: { page: current, pageSize, total, totalPages }
    }
  })()
}

export function receiveStock(db, { items, note = '' } = {}) {
  if (typeof note !== 'string' || note.length > 120 || !Array.isArray(items) || !items.length || items.length > 100 ||
    items.some(row => typeof row?.id !== 'string' || !row.id || !Number.isSafeInteger(row.revision) || row.revision < 0 ||
      !Number.isSafeInteger(row.quantity) || row.quantity < 1) || new Set(items.map(row => row.id)).size !== items.length) {
    throw new AppError(400, 40000, '每批可入库 1 至 100 款不同商品，请核对实际收货件数和备注')
  }

  return db.transaction(() => {
    const pending = items.map(row => {
      const product = findAnyProductById(db, row.id)
      if (!product || product.status !== 'active' || product.revision !== row.revision ||
        (product.stock && product.stock_status === 'soldOut')) {
        throw new AppError(409, 40901, `商品 ${row.id} 已变化，整批未入库，请刷新后重新核对`, { id: row.id })
      }
      const balance = product.stock + row.quantity
      if (!Number.isSafeInteger(balance)) throw new AppError(400, 40000, '入库后库存超出范围')
      return { product, balance }
    })
    const units = items.reduce((sum, row) => sum + row.quantity, 0)
    if (!Number.isSafeInteger(units)) throw new AppError(400, 40000, '合计件数超出范围')
    for (const { product, balance } of pending) {
      changeStock(db, product, balance, 'receive', { note: note.trim() || '批量入库' })
    }
    return { products: pending.length, units }
  }).immediate()
}
