import { pickupDetail } from './storePickup.js'
import { pricingSnapshot } from '../utils/pricingSnapshot.js'
import { groupOrderItems, listOrderItemsByOrderId } from '../repositories/orderRepository.js'

export const ORDER_STATUS_LABELS = {
  pendingPreparation: '待备货',
  readyForPickup: '待自提',
  pendingShipment: '待发货',
  pendingReceipt: '待收货',
  completed: '已完成',
  cancelled: '已取消'
}

function mapOrderItem(row) {
  return {
    id: row.id,
    product_id: row.product_id,
    product_title_snapshot: row.product_title_snapshot,
    product_cover_snapshot: row.product_cover_snapshot,
    spec_label_snapshot: row.spec_label_snapshot,
    unit_price_snapshot: row.unit_price_snapshot,
    quantity: row.quantity,
    line_total: row.line_total
  }
}

function mapOrder(row, rows, admin) {
  const items = rows.map(mapOrderItem)

  return {
    id: row.id,
    order_no: row.order_no,
    ...(admin ? { user_id: row.user_id } : {}),
    ...(row.pickup_store && { pickup_store: row.pickup_store }),
    carrier: row.carrier,
    tracking_no: row.tracking_no,
    shipped_at: row.shipped_at,
    received_at: row.received_at,
    status: row.status,
    status_label: row.status_label,
    total_amount: row.total_amount,
    ...pricingSnapshot(row),
    shipping_fee: row.shipping_fee,
    coupon_id: row.coupon_id,
    coupon_name_snapshot: row.coupon_name_snapshot,
    remark: row.remark,
    receiver_name_snapshot: row.receiver_name_snapshot,
    receiver_phone_snapshot: row.receiver_phone_snapshot,
    receiver_region_snapshot: row.receiver_region_snapshot,
    receiver_address_snapshot: row.receiver_address_snapshot,
    created_at: row.created_at,
    updated_at: row.updated_at,
    item_count: items.reduce((sum, item) => sum + item.quantity, 0),
    items
  }
}

export function orderSummary(db, row, { admin = false } = {}) {
  const result = mapOrder(row, listOrderItemsByOrderId(db, row.id), admin)
  if (row.pickup_store) result.pickup = pickupDetail(db, row, admin)
  if (row.status === 'completed') {
    const cases = db.prepare(`SELECT ticket.id, ticket.item_id, ticket.status FROM product_returns ticket
      JOIN order_items item ON item.id=ticket.item_id WHERE item.order_id=? ORDER BY ticket.id`).all(row.id)
    const latest = new Map(cases.map(ticket => [ticket.item_id, ticket]))
    for (const item of result.items) {
      if (latest.has(item.id)) item.latest_return = latest.get(item.id)
    }
  }
  return result
}

export function orderSummaries(db, rows, { admin = false } = {}) {
  const items = groupOrderItems(db, rows)
  return rows.map(row => mapOrder(row, items.get(row.id), admin))
}
