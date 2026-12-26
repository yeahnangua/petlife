import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRouter, createWebHashHistory } from 'vue-router'

const userApi = vi.hoisted(() => ({
  claimCoupon: vi.fn(), getCoupons: vi.fn()
}))

vi.mock('@/api/user', () => userApi)

import { useCouponStore } from '@/stores/coupons'
import CouponListView from '@/views/CouponListView.vue'

function createTestRouter() {
  return createRouter({
    history: createWebHashHistory(),
    routes: [{ path: '/coupons', component: CouponListView }]
  })
}

describe('coupon list view', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    userApi.getCoupons.mockReset()
  })

  it('renders the current account coupon list from the real user coupon api', async () => {
    userApi.getCoupons.mockResolvedValue({
      list: [
        {
          id: 'uc_demo_001',
          campaign_id: 'coupon_cart_199_35',
          name: '购物车唤醒券',
          description: '满 199 减 35',
          discount_amount: 35,
          min_order_amount: 199,
          target_type: 'product',
          status: 'available',
          available: false,
          unavailable_reason: 'coupon threshold is not met',
          valid_to: '2099-12-31 23:59:59'
        },
        {
          id: 'uc_used_001',
          campaign_id: 'coupon_old',
          name: '旧券',
          description: '已使用',
          discount_amount: 10,
          min_order_amount: 99,
          target_type: 'service',
          status: 'used',
          available: false,
          unavailable_reason: 'coupon is unavailable',
          valid_to: '2026-01-31 23:59:59'
        },
        {
          id: 'uc_disabled_001',
          campaign_id: 'coupon_disabled',
          name: '停用券',
          description: '不可用',
          discount_amount: 5,
          min_order_amount: 59,
          target_type: 'universal',
          status: 'disabled',
          available: false,
          unavailable_reason: 'coupon is unavailable',
          valid_to: '2026-01-31 23:59:59'
        }
      ]
    })

    const router = createTestRouter()
    router.push('/coupons')
    await router.isReady()

    const wrapper = mount(CouponListView, {
      global: {
        plugins: [router]
      }
    })

    await flushPromises()

    expect(userApi.getCoupons).toHaveBeenCalledWith({ offers: 1 })
    expect(wrapper.text()).toContain('我的优惠券')
    expect(wrapper.text()).toContain('购物车唤醒券')
    expect(wrapper.text()).toContain('商品券')
    expect(wrapper.text()).toContain('¥35')
    expect(wrapper.text()).toContain('满 199 可用')
    expect(wrapper.text()).toContain('已使用')
    expect(wrapper.text()).toContain('旧券')
    expect(wrapper.text()).toContain('预约服务券')
    expect(wrapper.text()).not.toContain('不可用')
    expect(wrapper.text()).not.toContain('停用券')
    expect(wrapper.text()).not.toContain('coupon threshold is not met')
    expect(wrapper.text()).not.toContain('coupon is unavailable')
  })

  it('separates upcoming and expired coupons and uses store time across midnight', async () => {
    const coupon = { status: 'available', discount_amount: 20, available: false }
    userApi.getCoupons.mockResolvedValue({ list: [
      { ...coupon, id: 'soon', name: '明日券', valid_from: '2026-12-31 16:00:00', unavailable_reason: 'coupon is not yet valid' },
      { ...coupon, id: 'old', name: '旧活动', unavailable_reason: 'coupon is expired' }
    ] })
    const wrapper = mount(CouponListView)
    await flushPromises()
    expect(wrapper.text()).toContain('尚未生效 · 2027-01-01 00:00:00')
    expect(wrapper.text()).toContain('优惠券已过期')
    expect(wrapper.text()).not.toContain('待使用')
  })

  it('refreshes offers after a claim conflict and leaves other coupons available', async () => {
    const offer = { id: 'offer', name: '新活动', discount_amount: 5, target_type: 'service' }
    userApi.getCoupons.mockResolvedValueOnce({ offers: [offer] }).mockResolvedValueOnce({ list: [] })
    userApi.claimCoupon.mockRejectedValueOnce(new Error('已领完'))
    const wrapper = mount(CouponListView)
    await flushPromises()
    await wrapper.get('button[aria-label="领取新活动"]').trigger('click')
    await flushPromises()
    expect(userApi.claimCoupon).toHaveBeenCalledWith('offer')
    expect(wrapper.get('[role=status]').text()).toContain('已领完')
    expect(wrapper.find('.coupons__offer').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps the best applicable discount, ignoring late responses and clearing stale coupons on failure', async () => {
    const store = useCouponStore()
    let finish
    userApi.getCoupons.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const first = store.fetchCoupons({ target: 'product' })
    userApi.getCoupons.mockResolvedValueOnce({ list: [
      { id: 'a', available: true, discount_amount: 5 },
      { id: 'b', available: true, discount_amount: 30 },
      { id: 'c', available: false, discount_amount: 50 }
    ] })
    await store.fetchCoupons({ target: 'service' })
    finish({ list: [] })
    await first
    expect(store.bestCoupon.id).toBe('b')
    userApi.getCoupons.mockRejectedValueOnce(new Error('请求失败'))
    await store.fetchCoupons()
    expect(store.error).toBe('请求失败')
    expect(store.bestCoupon).toBeNull()
  })
})
