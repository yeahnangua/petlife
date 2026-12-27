import { randomInt } from 'node:crypto'
import { findActiveStoreById } from '../repositories/storeRepository.js'
import { recordReceipt } from '../repositories/orderRepository.js'
import { AppError } from '../utils/appError.js'
import { requireString } from '../utils/validators.js'

export const pickupStates = ['pendingPreparation', 'readyForPickup']

// New clients must explicitly confirm the location and final amount. Old
// delivery clients can never turn a missing address into a pickup request.
export function pickupDestination(db, payload) {
  const pickup = payload.pickup
  if (!pickup || payload.address_id !== undefined || !payload.confirmation) {
    throw new AppError(400, 40000, '请选择一种收货方式并核对自提信息')
  }
  const name = requireString(pickup.name, 'name')
  const phone = requireString(pickup.phone, 'phone').replace(/[ ()-]/g, '')
  if (name.length > 50 || /[\r\n\t]/.test(name) || !/^\+?\d{7,15}$/.test(phone)) {
    throw new AppError(400, 40000, '请检查提货人姓名和联系电话')
  }
  const store = findActiveStoreById(db, requireString(pickup.store_id, 'store_id'))
  if (!store?.pickup_enabled) throw new AppError(409, 40910, '这家门店当前不接受自提，请重新选择')
  const snapshot = {
    store_id: store.id, store_name: store.name, address: store.address,
    phone: store.phone, business_hours: store.business_hours
  }
  return { receiver_name: name, receiver_phone: phone, region: '', detail_address: '', snapshot }
}

export function createPickup(db, orderId, snapshot) {
  db.prepare(`INSERT INTO order_pickups (order_id,store_id,store_name,address,phone,business_hours)
    VALUES (@orderId,@store_id,@store_name,@address,@phone,@business_hours)`).run({ orderId, ...snapshot })
}

export function pickupDetail(db, order, admin) {
  const showCode = !admin && order.status === 'readyForPickup'
  return db.prepare(`SELECT store_id, store_name, address, phone, business_hours, ready_at${showCode ? ', code' : ''}
    FROM order_pickups WHERE order_id=?`).get(order.id)
}

export function checkStoreChange(db, current, next) {
  // Pausing new orders is safe. Existing customers still need their chosen counter.
  if (next?.status === 'active' && ['name', 'address', 'phone', 'business_hours'].every(key => next[key] === current[key])) return
  const open = db.prepare(`SELECT 1 FROM order_pickups p JOIN orders o ON p.order_id=o.id
    WHERE p.store_id=? AND o.status IN ('pendingPreparation','readyForPickup') LIMIT 1`).get(current.id)
  if (open) throw new AppError(409, 40900, '这家门店还有未完成的自提订单，可先关闭自提接单，完成交接后再变更门店资料或停用')
}

// Called inside the order status transaction. A mismatch must commit the
// per-order attempt counter but leave both the order and stock untouched.
export function processPickup(db, order, status, code, timestamp) {
  if (order.status === 'pendingPreparation' && status === 'readyForPickup') {
    const value = String(randomInt(1000000)).padStart(6, '0')
    const result = db.prepare('UPDATE order_pickups SET ready_at=?, code=? WHERE order_id=? AND ready_at IS NULL')
      .run(timestamp, value, order.id)
    if (!result.changes) throw new AppError(409, 40900, '自提信息已变化，请刷新订单')
    return
  }
  if (order.status !== 'readyForPickup' || status !== 'completed') {
    throw new AppError(409, 40900, '请按备货、自提核销的顺序处理订单')
  }
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    throw new AppError(400, 40000, '请填写顾客出示的 6 位自提码')
  }
  const row = db.prepare('SELECT code, failed_checks, retry_at FROM order_pickups WHERE order_id=?').get(order.id)
  if (!row?.code) throw new AppError(409, 40900, '自提信息已变化，请刷新订单')
  const now = Math.floor(Date.now() / 1000)
  const retry = new AppError(429, 42900, '连续多次核对失败，请稍等 1 分钟再试')
  if (row.retry_at > now) throw retry
  if (code !== row.code) {
    const blocked = row.failed_checks >= 4
    db.prepare('UPDATE order_pickups SET failed_checks=?,retry_at=? WHERE order_id=?')
      .run(blocked ? 0 : row.failed_checks + 1, blocked ? now + 60 : 0, order.id)
    return blocked ? retry : new AppError(400, 40000, '自提码不匹配，请核对订单号和顾客出示的自提码')
  }
  recordReceipt(db, order.id, timestamp)
}
