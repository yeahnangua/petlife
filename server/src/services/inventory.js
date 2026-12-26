import { AppError } from '../utils/appError.js'
import { findAnyProductById, updateProductInventory } from '../repositories/productRepository.js'

function load(db, id) {
  const product = findAnyProductById(db, id)
  if (!product) throw new AppError(404, 40400, '找不到这件商品')
  return product
}

export function recordMovement(db, product, balance, kind, note = '', orderId = null) {
  if (balance === product.stock) return
  db.prepare(`INSERT INTO stock_movements(product_id,kind,previous,balance,note,order_id)
    VALUES(?,?,?,?,?,?)`).run(product.id, kind, product.stock, balance, note, orderId)
}

// A nonempty product marked sold out has been withheld by the store. Adding
// units or returning a reservation should not override that explicit hold.
export function changeStock(db, product, balance, kind, { note, orderId } = {}) {
  const held = product.stock > 0 && product.stock_status === 'soldOut'
  updateProductInventory(db, {
    id: product.id,
    stock: balance,
    stock_status: balance > 0 && !held ? 'inStock' : 'soldOut',
    updated_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
  })
  recordMovement(db, product, balance, kind, note, orderId)
}

function readInventory(db, product, before) {
  const rows = db.prepare(`SELECT m.id, m.kind, m.previous, m.balance, m.note, m.created_at, o.order_no
    FROM stock_movements m LEFT JOIN orders o ON m.order_id=o.id
    WHERE m.product_id=? AND m.id<? ORDER BY m.id DESC LIMIT 13`).all(product.id, before)
  const { id, revision, title, stock, stock_status, status } = product
  const { waiting_count } = db.prepare('SELECT COUNT(*) AS waiting_count FROM restock_watches WHERE product_id=?').get(id)
  return { item: { id, revision, title, stock, stock_status, status, waiting_count }, list: rows.slice(0, 12), more: rows.length > 12 }
}

export function getInventory(db, id, before) {
  if (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d*$/.test(before) || !Number.isSafeInteger(Number(before)))) {
    throw new AppError(400, 40000, '无效的流水位置')
  }
  return db.transaction(() => readInventory(db, load(db, id), Number(before ?? Number.MAX_SAFE_INTEGER)))()
}

export function adjustInventory(db, id, payload) {
  const { kind, quantity, revision, note = '' } = payload || {}
  if (!['receive', 'loss', 'count'].includes(kind) || !Number.isSafeInteger(quantity) ||
      quantity < (kind === 'count' ? 0 : 1) || !Number.isSafeInteger(revision) || revision < 0) {
    throw new AppError(400, 40000, '请检查变动类型和件数')
  }
  if (typeof note !== 'string' || note.length > 120 || (kind !== 'receive' && !note.trim())) {
    throw new AppError(400, 40000, '报损和盘点需填写原因，最多 120 字')
  }
  return db.transaction(() => {
    const product = load(db, id)
    if (product.revision !== revision) throw new AppError(409, 40901, '商品或库存已有变化，请重新载入后核对')
    const balance = kind === 'count' ? quantity : product.stock + (kind === 'loss' ? -quantity : quantity)
    if (!Number.isSafeInteger(balance) || balance < 0 || balance === product.stock) {
      throw new AppError(400, 40000, '库存数量未变或超出范围')
    }
    changeStock(db, product, balance, kind, { note: note.trim() })
    return readInventory(db, load(db, id), Number.MAX_SAFE_INTEGER)
  }).immediate()
}
