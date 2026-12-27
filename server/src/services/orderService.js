import { pickupDestination, createPickup, pickupStates } from './storePickup.js'
import { checkConfirmation } from '../utils/confirmation.js'
import { withOrderReviews } from './reviews.js'
import { ORDER_STATUS_LABELS, orderSummaries, orderSummary } from './orderSummary.js'
import { randomUUID } from 'node:crypto'
import { AppError } from '../utils/appError.js'
import { requireString } from '../utils/validators.js'
import { findAddressById } from '../repositories/addressRepository.js'
import { deleteCartItemsByIds } from '../repositories/cartRepository.js'
import {
  createOrder,
  createOrderItem,
  findOrderById,
  findSubmittedOrderId,
  recordOrderRequest,
  recordReceipt,
  listOrderItemsByOrderId,
  listOrdersByUserId,
  updateOrderStatus
} from '../repositories/orderRepository.js'
import { changeStock } from './inventory.js'
import { findAnyProductById } from '../repositories/productRepository.js'
import { getCart } from './cartService.js'
import { PRODUCT_ORDER_SHIPPING_FEE, getRedeemableCoupon, markCouponUsed } from './couponService.js'

function now() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

function formatOrderNumber(date = new Date()) {
  const parts = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
    String(date.getHours()).padStart(2, '0'),
    String(date.getMinutes()).padStart(2, '0'),
    String(date.getSeconds()).padStart(2, '0')
  ]

  return `PO${parts.join('')}${randomUUID().slice(0, 4).toUpperCase()}`
}

function getUnitPrice(product) {
  return product.member_price ?? product.price
}

function getSelectedCartItems(db, userId) {
  return getCart(db, userId).list.filter((item) => item.isValid && item.selected)
}

function loadOwnedOrder(db, userId, orderId) {
  const order = findOrderById(db, userId, orderId)
  if (!order) {
    throw new AppError(404, 40400, 'order not found')
  }

  return order
}

function getAddressSnapshot(db, userId, addressId) {
  const address = findAddressById(db, userId, addressId)
  if (!address) {
    throw new AppError(404, 40400, 'address not found')
  }

  return address
}

function getCheckoutItems(db, userId, payload) {
  // Absence is the legacy cart path. Invalid direct input must never fall back to it.
  if (payload.direct_item !== undefined) {
    const item = payload.direct_item
    if (!item || payload.cart_items !== undefined || !Array.isArray(item.options) ||
        !Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      throw new AppError(400, 40000, '请检查商品规格和购买数量')
    }
    return [{
      productId: requireString(item.product_id, 'product_id'),
      options: item.options,
      quantity: item.quantity,
      expectedPrice: item.unit_price
    }]
  }

  const selected = getSelectedCartItems(db, userId)
  if (payload.cart_items !== undefined) {
    const snapshot = payload.cart_items
    const byId = new Map(selected.map((item) => [item.id, item]))
    if (!Array.isArray(snapshot) || snapshot.length !== selected.length || snapshot.some((line) => {
      const item = byId.get(line?.id)
      if (!item) return true
      byId.delete(item.id)
      return item.quantity !== line.quantity || getUnitPrice(item.product) !== line.unit_price
    })) {
      throw new AppError(409, 40900, '购物车或价格已变化，请刷新后重新确认')
    }
  }
  if (!selected.length) throw new AppError(409, 40900, 'no selected valid cart items')
  return selected
}

function getDirectSpecLabel(product, options) {
  const groups = JSON.parse(product.specs_json)
  if (options.length !== groups.length || groups.some((group, i) => !group.options.includes(options[i]))) {
    throw new AppError(409, 40900, '商品规格已更新，请重新选择')
  }
  return options.join(' · ') || '默认规格'
}

function buildOrderItems(db, cartItems) {
  const reservations = new Map()

  const lines = cartItems.map((item, index) => {
    const reservation = reservations.get(item.productId)
    const product = reservation?.product ?? findAnyProductById(db, item.productId)
    if (!product || product.status !== 'active') {
      throw new AppError(409, 40900, 'product is unavailable')
    }

    const reservedQuantity = (reservation?.quantity ?? 0) + item.quantity
    reservations.set(product.id, { product, quantity: reservedQuantity })

    if (product.stock_status === 'soldOut' || product.stock < reservedQuantity) {
      throw new AppError(409, 40900, 'product stock is insufficient')
    }

    const unitPrice = getUnitPrice(product)
    if (item.expectedPrice !== undefined && item.expectedPrice !== unitPrice) {
      throw new AppError(409, 40900, '商品价格已更新，请刷新后重新确认')
    }

    return {
      id: `oi_${String(index + 1).padStart(2, '0')}_${randomUUID().slice(0, 6)}`,
      product_id: product.id,
      product_title_snapshot: product.title,
      product_cover_snapshot: product.cover_url,
      spec_label_snapshot: item.options ? getDirectSpecLabel(product, item.options) : item.specLabel,
      unit_price_snapshot: unitPrice,
      quantity: item.quantity,
      line_total: unitPrice * item.quantity
    }
  })
  return { lines, reservations }
}

// All variants of a product draw from one stock balance.
function quantitiesByProduct(items) {
  const quantities = new Map()
  for (const item of items) {
    quantities.set(item.product_id, (quantities.get(item.product_id) || 0) + item.quantity)
  }
  return quantities
}

export function createUserOrder(db, userId, payload) {
  const pickup = payload.pickup !== undefined
  const addressId = pickup ? null : requireString(payload.address_id, 'address_id')
  const remark = payload.remark == null ? '' : String(payload.remark).trim()
  const requestId = payload.request_id === undefined ? '' : requireString(payload.request_id, 'request_id')
  if (requestId.length > 100) throw new AppError(400, 40000, 'invalid request_id')

  const transaction = db.transaction(() => {
    // Deduplicate before touching stock, the basket or a previously redeemed coupon.
    if (requestId) {
      const previous = findSubmittedOrderId(db, userId, requestId)
      if (previous) return previous
    }
    const address = pickup ? pickupDestination(db, payload) : getAddressSnapshot(db, userId, addressId)
    const selectedCartItems = getCheckoutItems(db, userId, payload)
    const timestamp = now()
    const { lines, reservations } = buildOrderItems(db, selectedCartItems)
    const subtotalAmount = lines.reduce((sum, item) => sum + item.line_total, 0)
    const coupon = getRedeemableCoupon(db, userId, payload.coupon_id, subtotalAmount, 'product')
    const discountAmount = coupon ? Math.min(coupon.discount_amount, subtotalAmount) : 0
    const productPayableAmount = Math.max(subtotalAmount - discountAmount, 0)
    const shippingFee = !pickup && subtotalAmount > 0 ? PRODUCT_ORDER_SHIPPING_FEE : 0
    const status = pickup ? 'pendingPreparation' : 'pendingShipment'
    const order = {
      id: `order_${randomUUID().slice(0, 8)}`,
      order_no: formatOrderNumber(),
      user_id: userId,
      status,
      status_label: ORDER_STATUS_LABELS[status],
      total_amount: productPayableAmount,
      subtotal_amount: subtotalAmount,
      shipping_fee: shippingFee,
      discount_amount: discountAmount,
      payable_amount: productPayableAmount + shippingFee,
      coupon_id: coupon?.id ?? '',
      coupon_name_snapshot: coupon?.name ?? '',
      remark,
      receiver_name_snapshot: address.receiver_name,
      receiver_phone_snapshot: address.receiver_phone,
      receiver_region_snapshot: address.region,
      receiver_address_snapshot: address.detail_address,
      created_at: timestamp,
      updated_at: timestamp
    }

    checkConfirmation(payload.confirmation, {
      ...(pickup ? address.snapshot : {
        receiver_name: address.receiver_name,
        receiver_phone: address.receiver_phone,
        region: address.region,
        detail_address: address.detail_address
      }),
      shipping: shippingFee,
      discount: discountAmount,
      payable: order.payable_amount
    }, '收货信息或应付金额已变化，请刷新后重新确认')
    createOrder(db, order)
    if (pickup) createPickup(db, order.id, address.snapshot)
    if (coupon) {
      markCouponUsed(db, coupon.id, order.id, timestamp)
    }

    for (const line of lines) createOrderItem(db, { ...line, order_id: order.id })
    for (const { product, quantity } of reservations.values()) {
      changeStock(db, product, product.stock - quantity, 'sale', { orderId: order.id })
    }

    if (!payload.direct_item) {
      deleteCartItemsByIds(db, userId, selectedCartItems.map((item) => item.id))
    }
    if (requestId) recordOrderRequest(db, userId, requestId, order.id)

    return order.id
  })

  return getUserOrderDetail(db, userId, transaction.immediate())
}

export function getUserOrders(db, userId) {
  return orderSummaries(db, listOrdersByUserId(db, userId))
}

export function getUserOrderDetail(db, userId, orderId) {
  return withOrderReviews(db, orderSummary(db, loadOwnedOrder(db, userId, orderId)))
}

export function cancelUserOrder(db, userId, orderId, expectedStatus) {
  const transaction = db.transaction(() => {
    const currentOrder = loadOwnedOrder(db, userId, orderId)
    if (pickupStates.includes(currentOrder.status) && currentOrder.status !== expectedStatus) {
      throw new AppError(409, 40900, '自提订单状态已变化，请刷新核对后再取消')
    }
    if (currentOrder.status !== 'pendingShipment' && !pickupStates.includes(currentOrder.status)) {
      throw new AppError(409, 40900, 'order cannot be cancelled')
    }
    const timestamp = now()
    const items = listOrderItemsByOrderId(db, orderId)

    updateOrderStatus(db, {
      id: orderId,
      user_id: userId,
      status: 'cancelled',
      status_label: ORDER_STATUS_LABELS.cancelled,
      updated_at: timestamp
    })

    for (const [id, quantity] of quantitiesByProduct(items)) {
      const product = findAnyProductById(db, id)
      if (product) changeStock(db, product, product.stock + quantity, 'cancel', { orderId })
    }
  })

  transaction.immediate()

  return getUserOrderDetail(db, userId, orderId)
}

export function confirmUserReceipt(db, userId, orderId) {
  return db.transaction(() => {
    const order = loadOwnedOrder(db, userId, orderId)
    if (order.status === 'completed' && order.received_at) return withOrderReviews(db, orderSummary(db, order))
    if (order.status !== 'pendingReceipt') throw new AppError(409, 40900, 'order is not awaiting receipt')

    const timestamp = now()
    recordReceipt(db, orderId, timestamp)
    updateOrderStatus(db, {
      id: orderId, user_id: userId, status: 'completed',
      status_label: ORDER_STATUS_LABELS.completed, updated_at: timestamp
    })
    return getUserOrderDetail(db, userId, orderId)
  }).immediate()
}
