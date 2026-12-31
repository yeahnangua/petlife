import { catalogImage } from '@/lib/catalogImage'
import { getPersistedProductOrderBreakdown } from '@/lib/pricing'

function formatAddress(order = {}) {
  return [order.receiver_region_snapshot, order.receiver_address_snapshot].filter(Boolean).join(' ')
}

function adaptOrderItem(item = {}) {
  return {
    id: `${item.product_id}-${item.spec_label_snapshot}`,
    lineId: item.id,
    latestReturn: item.latest_return,
    review: item.review,
    productId: item.product_id,
    title: item.product_title_snapshot,
    cover: catalogImage(item.product_cover_snapshot),
    specLabel: item.spec_label_snapshot,
    quantity: item.quantity,
    unitPrice: item.unit_price_snapshot,
    totalAmount: item.line_total
  }
}

export function adaptOrder(order = {}) {
  const items = Array.isArray(order.items) ? order.items.map(adaptOrderItem) : []
  const rawTotalAmount = order.total_amount ?? order.totalAmount ?? 0
  const amountBreakdown = getPersistedProductOrderBreakdown(rawTotalAmount)
  const subtotalAmount = order.subtotal_amount ?? amountBreakdown.subtotal
  const shippingAmount = order.shipping_fee ?? amountBreakdown.shipping
  const discountAmount = order.discount_amount ?? 0
  const payableAmount = order.payable_amount ?? amountBreakdown.payable

  return {
    id: order.id,
    kind: 'product',
    orderNo: order.order_no,
    status: order.status,
    statusLabel: order.status_label,
    createdAt: order.created_at,
    pickupStore: order.pickup_store,
    pickup: order.pickup,
    carrier: order.carrier,
    trackingNo: order.tracking_no,
    shippedAt: order.shipped_at,
    receivedAt: order.received_at,
    receiver: order.receiver_name_snapshot,
    receiverPhone: order.receiver_phone_snapshot,
    totalAmount: rawTotalAmount,
    subtotalAmount,
    shippingAmount,
    discountAmount,
    payableAmount,
    couponId: order.coupon_id || '',
    couponName: order.coupon_name_snapshot || '',
    itemCount: order.item_count ?? items.reduce((sum, item) => sum + (item.quantity || 0), 0),
    address: formatAddress(order),
    remark: order.remark,
    items
  }
}

export function adaptBooking(booking = {}) {
  const subtotalAmount = booking.subtotal_amount ?? booking.service_price_snapshot ?? 0
  const discountAmount = booking.discount_amount ?? 0
  const payableAmount = booking.payable_amount ?? Math.max(subtotalAmount - discountAmount, 0)

  return {
    id: booking.id,
    kind: 'service',
    orderNo: booking.booking_no,
    status: booking.status,
    statusLabel: booking.status_label,
    createdAt: booking.created_at,
    totalAmount: payableAmount,
    subtotalAmount,
    discountAmount,
    payableAmount,
    couponId: booking.coupon_id || '',
    couponName: booking.coupon_name_snapshot || '',
    service: {
      title: booking.service_title_snapshot,
      cover: catalogImage(booking.service_cover_snapshot)
    },
    pet: {
      name: booking.pet_name_snapshot,
      avatar: booking.pet_avatar_snapshot
    },
    scheduledAt: booking.scheduled_at || [booking.booking_date, booking.time_slot_label_snapshot].filter(Boolean).join(' '),
    store: booking.store_name_snapshot
  }
}
