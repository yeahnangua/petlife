import { AppError } from '../utils/appError.js'
import { checkConfirmation } from '../utils/confirmation.js'
import { addCartItemForUser, getCart, validChoice } from './cartService.js'

// Each flavour/size keeps its own latest purchase. Windowing before the join
// avoids fetching every historical photo or any delivery and contact details.
function history(db, userId) {
  return db.prepare(`
    WITH purchases AS (
      SELECT i.id, i.product_id, i.spec_label_snapshot AS spec, i.unit_price_snapshot AS previous,
             i.product_title_snapshot AS last_title, i.product_cover_snapshot AS last_cover,
             i.quantity, o.created_at, o.id AS order_id,
             COUNT(*) OVER (PARTITION BY i.product_id, i.spec_label_snapshot) AS times,
             ROW_NUMBER() OVER (PARTITION BY i.product_id, i.spec_label_snapshot
               ORDER BY o.created_at DESC, o.rowid DESC, i.rowid DESC) AS position
      FROM orders o JOIN order_items i ON i.order_id = o.id
      WHERE o.user_id=? AND o.status='completed'
    )
    SELECT h.*, p.title, p.cover_url, p.status, p.stock, p.stock_status, p.specs_json,
           COALESCE(p.member_price, p.price) AS price
    FROM purchases h JOIN products p ON p.id=h.product_id
    WHERE h.position=1 ORDER BY h.created_at DESC, h.id
  `).all(userId)
}

function readList(db, userId) {
  const cart = new Map()
  const reserved = new Map()
  for (const item of getCart(db, userId).list) {
    if (!item.isValid) continue
    cart.set(JSON.stringify([item.productId, item.specKey]), item)
    if (item.selected) reserved.set(item.productId, (reserved.get(item.productId) || 0) + item.quantity)
  }
  return history(db, userId).map(row => {
    const id = row.product_id
    const key = row.spec.replaceAll(' · ', '|')
    const item = cart.get(JSON.stringify([id, key]))
    const active = row.status === 'active'
    const state = !active ? 'retired'
      : row.stock_status === 'soldOut' || !row.stock ? 'soldOut'
        : !validChoice(row, key, row.spec) ? 'changed' : 'available'
    return {
      id: row.id, product_id: id, order_id: row.order_id, last_order: row.created_at,
      times: row.times, previous_price: row.previous, previous_quantity: row.quantity,
      cover: active ? row.cover_url : row.last_cover, state,
      // Share the balance across variants. Matching unchecked lines will also
      // be selected on merge, so the client needs to budget for them.
      remaining: state === 'available' ? Math.max(0, row.stock - (reserved.get(id) || 0)) : 0,
      confirmation: {
        title: active ? row.title : row.last_title, spec: row.spec, price: active ? row.price : null,
        cart_id: item?.id ?? null, in_cart: item?.quantity ?? 0, selected: item?.selected ?? false
      }
    }
  })
}

export function getReplenishment(db, userId) {
  return db.transaction(() => ({ list: readList(db, userId) }))()
}

export function addReplenishment(db, userId, body) {
  const lines = body?.items
  if (!Array.isArray(lines) || !lines.length || lines.some(line =>
    typeof line?.id !== 'string' || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || !line.confirmation
  ) || new Set(lines.map(line => line.id)).size !== lines.length) {
    throw new AppError(400, 40000, '请核对所选商品和补货数量')
  }
  return db.transaction(() => {
    const available = new Map(readList(db, userId).map(row => [row.id, row]))
    const reserved = new Map()
    const stale = '商品或购物车已有变化，请刷新清单后重新确认'
    for (const line of lines) {
      const row = available.get(line.id)
      if (row?.state !== 'available') throw new AppError(409, 40900, stale)
      checkConfirmation(line.confirmation, row.confirmation, stale)
      const { product_id, confirmation: { spec, in_cart, selected } } = row
      const total = (reserved.get(product_id) || 0) + line.quantity + (selected ? 0 : in_cart)
      if (total > row.remaining) throw new AppError(409, 40900, '同款商品合计超出库存，请刷新清单后调整数量')
      reserved.set(product_id, total)
      addCartItemForUser(db, userId, {
        product_id, quantity: line.quantity, spec_label: spec, spec_key: spec.replaceAll(' · ', '|')
      })
    }
    return getCart(db, userId)
  }).immediate()
}
