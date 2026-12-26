import { defineStore } from 'pinia'
import { getCoupons } from '@/api/user'

const unavailableReasonText = {
  'coupon is unavailable': '优惠券不可用',
  'campaign is disabled': '优惠活动已停用',
  'coupon is not yet valid': '优惠券尚未生效',
  'coupon is expired': '优惠券已过期',
  'coupon threshold is not met': '订单金额未满足使用门槛',
  'coupon target is not supported': '优惠券不适用于当前业务'
}

const targetTypeText = {
  product: '商品券',
  service: '预约服务券',
  universal: '通用券'
}

function formatUnavailableReason(reason = '') {
  return unavailableReasonText[reason] || reason
}

function adaptCoupon(coupon = {}) {
  return {
    id: coupon.id,
    campaignId: coupon.campaign_id,
    name: coupon.name,
    description: coupon.description,
    amount: coupon.discount_amount ?? 0,
    minOrderAmount: coupon.min_order_amount ?? 0,
    targetType: coupon.target_type || 'product',
    targetLabel: targetTypeText[coupon.target_type || 'product'] || coupon.target_type || '商品券',
    status: coupon.status,
    available: Boolean(coupon.available),
    // Wallet queries have no order subtotal. A spend minimum alone is not an expiry.
    walletActive: coupon.status === 'available' &&
      (coupon.available || coupon.unavailable_reason === 'coupon threshold is not met'),
    pending: coupon.unavailable_reason === 'coupon is not yet valid',
    unavailableReason: formatUnavailableReason(coupon.unavailable_reason || ''),
    validFrom: coupon.valid_from,
    validTo: coupon.valid_to
  }
}

export const useCouponStore = defineStore('coupons', {
  state: () => ({
    items: [],
    offers: [],
    activeRequest: null,
    loading: false,
    error: ''
  }),
  getters: {
    availableCoupons: (state) => state.items.filter((coupon) => coupon.available),
    bestCoupon: (state) => state.items.reduce((best, coupon) =>
      coupon.available && (!best || coupon.amount > best.amount) ? coupon : best, null),
    accountAvailableCoupons: (state) => state.items.filter((coupon) => coupon.walletActive),
    inactiveCoupons: (state) => state.items.filter((coupon) => coupon.status === 'available' && !coupon.walletActive),
    usedCoupons: (state) => state.items.filter((coupon) => coupon.status === 'used'),
    checkoutUnavailableCoupons: (state) => state.items.filter((coupon) => coupon.status === 'available' && !coupon.available)
  },
  actions: {
    async fetchCoupons(params = {}) {
      const request = Symbol()
      this.activeRequest = request
      this.loading = true
      this.error = ''

      try {
        const data = await getCoupons(params)
        if (request !== this.activeRequest) return []
        this.offers = (data.offers || []).map(adaptCoupon)
        this.items = (data.list || []).map(adaptCoupon)
        return this.items
      } catch (error) {
        if (request !== this.activeRequest) return []
        this.offers = []
        this.items = []
        this.error = error instanceof Error ? error.message : '优惠券加载失败'
        return []
      } finally {
        if (request === this.activeRequest) this.loading = false
      }
    }
  }
})
