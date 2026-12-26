import { getProductDetail } from '@/api/public'
import { adaptProductDetail } from '@/adapters/catalog'

export function newCheckoutId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0')).join('')
}

export function directCheckout(product, selectedSpecs, quantity) {
  return {
    path: '/order/confirm',
    query: {
      buy: product.id,
      option: product.specs.map((group) => selectedSpecs[group.group]),
      quantity: String(quantity),
      checkout: newCheckoutId()
    }
  }
}

// The URL survives authentication, editing addresses and refreshing. Re-read
// product data instead of trusting the browser for pricing and availability.
export async function loadDirectItem({ buy, option, quantity }) {
  const options = option === undefined ? [] : [option].flat()
  if (typeof buy !== 'string' || !buy || typeof quantity !== 'string' || !/^[1-9]\d*$/.test(quantity)) {
    throw new Error('购买信息不完整，请返回商品页重新选择')
  }
  const { item } = await getProductDetail(buy, { cache: 'no-store' })
  const product = adaptProductDetail(item)
  if (product.id !== buy || options.length !== product.specs.length ||
      product.specs.some((group, i) => !group.options.includes(options[i]))) {
    throw new Error('商品规格已更新，请返回商品页重新选择')
  }
  if (product.stockStatus === 'soldOut' || product.stock < Number(quantity)) {
    throw new Error('当前库存不足，请返回商品页调整数量')
  }
  return {
    id: buy, product, options, quantity: Number(quantity),
    specLabel: options.join(' · ') || '默认规格'
  }
}

export function checkoutPayload(items, direct) {
  const lines = items.map(({ id, quantity, product }) => ({
    id, quantity, unit_price: product.memberPrice ?? product.price
  }))
  if (!direct) return { cart_items: lines }
  const { id, ...line } = lines[0]
  return { direct_item: { product_id: id, options: items[0].options, ...line } }
}

const errors = {
  'product is unavailable': '商品已下架，请重新选择',
  'product stock is insufficient': '商品库存不足，请调整数量',
  'product not found': '暂时找不到这件商品',
  'no selected valid cart items': '请先在购物车勾选可购买的商品',
  'coupon is unavailable': '优惠券已不可用，请重新选择',
  'coupon is not yet valid': '优惠券尚未生效，请重新选择',
  'campaign is disabled': '优惠活动已停用，请重新选择',
  'coupon is expired': '优惠券已过期，请重新选择',
  'coupon threshold is not met': '订单金额未满足优惠券使用门槛',
  'pet not found': '宠物档案已更新，请重新选择',
  'service not found': '服务已下架，请更换服务',
  'store not found': '当前门店已暂停预约',
  'time slot not found': '该时段已取消，请重新选择',
  'service is not available for pet type': '该服务不适用于所选宠物，请重新选择',
  'address not found': '收货地址已更改，请重新选择'
}

export function checkoutError(error) {
  return errors[error?.message] || error?.message || '暂时无法确认订单，请稍后重试'
}
