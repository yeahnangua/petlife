export function createOrder(db, order) {
  db.prepare(
    `
      INSERT INTO orders (
        id,
        order_no,
        user_id,
        status,
        status_label,
        total_amount,
        subtotal_amount,
        shipping_fee,
        discount_amount,
        payable_amount,
        coupon_id,
        coupon_name_snapshot,
        remark,
        receiver_name_snapshot,
        receiver_phone_snapshot,
        receiver_region_snapshot,
        receiver_address_snapshot,
        created_at,
        updated_at
      ) VALUES (
        @id,
        @order_no,
        @user_id,
        @status,
        @status_label,
        @total_amount,
        @subtotal_amount,
        @shipping_fee,
        @discount_amount,
        @payable_amount,
        @coupon_id,
        @coupon_name_snapshot,
        @remark,
        @receiver_name_snapshot,
        @receiver_phone_snapshot,
        @receiver_region_snapshot,
        @receiver_address_snapshot,
        @created_at,
        @updated_at
      )
    `
  ).run(order)
}

function buildOrderFilters(filters = {}) {
  const clauses = ['1 = 1']
  const params = {}

  if (filters.status) {
    clauses.push('status = @status')
    params.status = filters.status
  }

  return { clauses, params }
}

export function createOrderItem(db, item) {
  db.prepare(
    `
      INSERT INTO order_items (
        id,
        order_id,
        product_id,
        product_title_snapshot,
        product_cover_snapshot,
        spec_label_snapshot,
        unit_price_snapshot,
        quantity,
        line_total
      ) VALUES (
        @id,
        @order_id,
        @product_id,
        @product_title_snapshot,
        @product_cover_snapshot,
        @spec_label_snapshot,
        @unit_price_snapshot,
        @quantity,
        @line_total
      )
    `
  ).run(item)
}

export function listOrdersByUserId(db, userId) {
  return db
    .prepare(
      `
        SELECT orders.*, (SELECT store_name FROM order_pickups WHERE order_id=orders.id) AS pickup_store
        FROM orders
        WHERE user_id = ?
        ORDER BY created_at DESC, id DESC
      `
    )
    .all(userId)
}

export function listOrders(db, filters = {}) {
  const { clauses, params } = buildOrderFilters(filters)

  return db
    .prepare(
      `
        SELECT orders.*, (SELECT store_name FROM order_pickups WHERE order_id=orders.id) AS pickup_store
        FROM orders
        WHERE ${clauses.join(' AND ')}
        ORDER BY created_at DESC, id DESC
      `
    )
    .all(params)
}

export function findOrderById(db, userId, orderId) {
  return db
    .prepare(
      `
        SELECT orders.*, (SELECT store_name FROM order_pickups WHERE order_id=orders.id) AS pickup_store
        FROM orders
        WHERE user_id = ? AND id = ?
        LIMIT 1
      `
    )
    .get(userId, orderId)
}

export function findOrderByIdForAdmin(db, orderId) {
  return db
    .prepare(
      `
        SELECT orders.*, (SELECT store_name FROM order_pickups WHERE order_id=orders.id) AS pickup_store
        FROM orders
        WHERE id = ?
        LIMIT 1
      `
    )
    .get(orderId)
}

export function listOrderItemsByOrderId(db, orderId) {
  return db
    .prepare(
      `
        SELECT *
        FROM order_items
        WHERE order_id = ?
        ORDER BY id ASC
      `
    )
    .all(orderId)
}

export function updateOrderStatus(db, order) {
  db.prepare(
    `
      UPDATE orders
      SET
        status = @status,
        status_label = @status_label,
        updated_at = @updated_at
      WHERE id = @id AND user_id = @user_id
    `
  ).run(order)
}

export function findSubmittedOrderId(db, userId, requestId) {
  return db.prepare('SELECT order_id FROM order_requests WHERE user_id = ? AND request_id = ?')
    .get(userId, requestId)?.order_id
}

export function recordOrderRequest(db, userId, requestId, orderId) {
  db.prepare('INSERT INTO order_requests (user_id, request_id, order_id) VALUES (?, ?, ?)')
    .run(userId, requestId, orderId)
}

// json_each keeps the number of bound parameters constant even for a long order history.
export function groupOrderItems(db, orders) {
  const byOrder = new Map(orders.map(order => [order.id, []]))
  if (byOrder.size) {
    const items = db.prepare(`
      SELECT * FROM order_items
      WHERE order_id IN (SELECT value FROM json_each(?))
      ORDER BY order_id, id
    `).iterate(JSON.stringify([...byOrder.keys()]))
    for (const item of items) byOrder.get(item.order_id).push(item)
  }
  return byOrder
}

export function recordShipment(db, id, carrier, trackingNo, shippedAt) {
  db.prepare('UPDATE orders SET carrier = ?, tracking_no = ?, shipped_at = ? WHERE id = ?')
    .run(carrier, trackingNo, shippedAt, id)
}

export function recordReceipt(db, id, receivedAt) {
  db.prepare('UPDATE orders SET received_at = ? WHERE id = ?').run(receivedAt, id)
}
