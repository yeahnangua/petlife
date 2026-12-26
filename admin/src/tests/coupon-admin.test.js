import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App.vue'
import { createAdminRouter } from '@/router'
import { ADMIN_KEY_STORAGE } from '@/stores/session'

const couponApi = vi.hoisted(() => ({
  listCouponCampaigns: vi.fn(),
  createCouponCampaign: vi.fn(),
  updateCouponCampaign: vi.fn(),
  issueCoupon: vi.fn(),
  listUserCoupons: vi.fn(),
  updateUserCoupon: vi.fn()
}))

vi.mock('@/api/coupons', () => couponApi)

function createCampaign(overrides = {}) {
  return {
    id: 'coupon_cart_199_35',
    name: '购物车唤醒券',
    description: '满 199 减 35',
    discount_amount: 35,
    min_order_amount: 199,
    target_type: 'product',
    total_limit: 1000,
    issued_count: 1,
    status: 'active',
    valid_from: '2026-01-01 00:00:00',
    valid_to: '2099-12-31 23:59:59',
    ...overrides
  }
}

function createUserCoupon(overrides = {}) {
  return {
    id: 'uc_demo_001',
    campaign_id: 'coupon_cart_199_35',
    user_id: 'u_demo_001',
    name: '购物车唤醒券',
    discount_amount: 35,
    min_order_amount: 199,
    target_type: 'product',
    status: 'available',
    ...overrides
  }
}

async function mountAdmin(path = '/coupons') {
  localStorage.setItem(ADMIN_KEY_STORAGE, 'demo-admin-key')
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createAdminRouter(pinia)
  router.push(path)
  await router.isReady()

  const wrapper = mount(App, {
    global: {
      plugins: [pinia, router]
    }
  })
  await flushPromises()

  return { router, wrapper }
}

describe('admin coupon management', () => {
  beforeEach(() => {
    localStorage.clear()
    Object.values(couponApi).forEach((mock) => mock.mockReset())
    couponApi.listCouponCampaigns.mockResolvedValue({ list: [createCampaign()] })
    couponApi.listUserCoupons.mockResolvedValue({ list: [createUserCoupon()] })
  })

  it('adds coupon management to the admin shell and renders existing campaigns', async () => {
    const { router, wrapper } = await mountAdmin('/coupons')

    expect(router.currentRoute.value.fullPath).toBe('/coupons')
    expect(wrapper.text()).toContain('优惠券')
    expect(wrapper.text()).toContain('购物车唤醒券')
    expect(wrapper.text()).toContain('满 199 减 35')
  })

  it('filters issued coupons by user and displays coupon statuses in Chinese', async () => {
    const { wrapper } = await mountAdmin('/coupons')

    expect(couponApi.listUserCoupons).toHaveBeenCalledWith({ user_id: 'u_demo_001' })
    expect(wrapper.text()).toContain('启用')
    expect(wrapper.text()).toContain('可用')
    expect(wrapper.text()).not.toContain('active')
    expect(wrapper.text()).not.toContain('available')

    couponApi.listUserCoupons.mockResolvedValueOnce({
      list: [createUserCoupon({ id: 'uc_used_001', user_id: 'u_member_002', status: 'used' })]
    })

    await wrapper.get('[data-test="coupon-filter-user-id"]').setValue('u_member_002')
    await wrapper.get('[data-test="filter-user-coupons"]').trigger('click')
    await flushPromises()

    expect(couponApi.listUserCoupons).toHaveBeenLastCalledWith({ user_id: 'u_member_002' })
    expect(wrapper.text()).toContain('u_member_002')
    expect(wrapper.text()).toContain('已使用')
  })

  it('can re-enable disabled campaigns and issued coupons', async () => {
    couponApi.listCouponCampaigns.mockResolvedValue({
      list: [createCampaign({ status: 'disabled' })]
    })
    couponApi.listUserCoupons.mockResolvedValue({
      list: [createUserCoupon({ status: 'disabled' })]
    })
    couponApi.updateCouponCampaign.mockResolvedValue({
      item: createCampaign({ status: 'active' })
    })
    couponApi.updateUserCoupon.mockResolvedValue({
      item: createUserCoupon({ status: 'available' })
    })

    const { wrapper } = await mountAdmin('/coupons')

    expect(wrapper.text()).toContain('停用')
    expect(wrapper.find('[data-test="enable-coupon_cart_199_35"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="enable-uc_demo_001"]').exists()).toBe(true)

    await wrapper.get('[data-test="enable-coupon_cart_199_35"]').trigger('click')
    await flushPromises()
    expect(couponApi.updateCouponCampaign).toHaveBeenCalledWith('coupon_cart_199_35', {
      name: '购物车唤醒券',
      description: '满 199 减 35',
      discount_amount: 35,
      min_order_amount: 199,
      total_limit: 1000,
      target_type: 'product',
      status: 'active',
      valid_from: '2026-01-01 00:00:00',
      valid_to: '2099-12-31 23:59:59'
    })

    await wrapper.get('[data-test="enable-uc_demo_001"]').trigger('click')
    await flushPromises()
    expect(couponApi.updateUserCoupon).toHaveBeenCalledWith('uc_demo_001', { status: 'available' })
  })

  it('creates a campaign, issues it to a user, and disables an issued coupon', async () => {
    couponApi.createCouponCampaign.mockResolvedValue({
      item: createCampaign({ id: 'coupon_summer_20', name: '夏日护理券', discount_amount: 20 })
    })
    couponApi.issueCoupon.mockResolvedValue({
      item: createUserCoupon({ id: 'uc_new_001', name: '夏日护理券' })
    })
    couponApi.updateUserCoupon.mockResolvedValue({
      item: createUserCoupon({ id: 'uc_demo_001', status: 'disabled' })
    })

    const { wrapper } = await mountAdmin('/coupons')

    await wrapper.get('[data-test="campaign-name"]').setValue('夏日护理券')
    await wrapper.get('[data-test="campaign-description"]').setValue('满 129 减 20')
    await wrapper.get('[data-test="campaign-discount"]').setValue('20')
    await wrapper.get('[data-test="campaign-threshold"]').setValue('129')
    await wrapper.get('[data-test="campaign-target"]').setValue('service')
    await wrapper.get('[data-test="campaign-limit"]').setValue('100')
    await wrapper.get('[data-test="campaign-valid-from"]').setValue('2099-06-01T08:00')
    await wrapper.get('[data-test="campaign-valid-to"]').setValue('2099-09-01T07:59:59')
    await wrapper.get('form.coupon-form').trigger('submit')
    await flushPromises()

    expect(couponApi.createCouponCampaign).toHaveBeenCalledWith({
      name: '夏日护理券',
      description: '满 129 减 20',
      discount_amount: 20,
      min_order_amount: 129,
      target_type: 'service',
      total_limit: 100,
      valid_from: '2099-06-01 00:00:00',
      valid_to: '2099-08-31 23:59:59'
    })

    await wrapper.get('[data-test="issue-user-id"]').setValue('u_demo_001')
    await wrapper.get('[data-test="issue-coupon_cart_199_35"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role=status]').text()).toContain('已向 u_demo_001 发放')
    expect(wrapper.text()).toContain('2 / 1000')
    expect(couponApi.issueCoupon).toHaveBeenCalledWith('coupon_cart_199_35', { user_id: 'u_demo_001' })

    await wrapper.get('[data-test="disable-uc_demo_001"]').trigger('click')
    await flushPromises()
    expect(couponApi.updateUserCoupon).toHaveBeenCalledWith('uc_demo_001', { status: 'disabled' })
  })

  it('requires an explicit recipient, disables exhausted campaigns and rejects reversed dates', async () => {
    couponApi.listCouponCampaigns.mockResolvedValue({ list: [createCampaign({ total_limit: 1 })] })
    const { wrapper } = await mountAdmin()
    expect(wrapper.get('[data-test=issue-user-id]').element.value).toBe('')
    await wrapper.get('[data-test=issue-user-id]').setValue('u_demo_001')
    expect(wrapper.get('[data-test=issue-coupon_cart_199_35]').element.disabled).toBe(true)
    expect(wrapper.text()).toContain('已发完')
    await wrapper.get('[data-test=campaign-name]').setValue('护理券')
    await wrapper.get('[data-test=campaign-description]').setValue('满百可用')
    await wrapper.get('[data-test=campaign-valid-from]').setValue('2099-10-01T12:00')
    await wrapper.get('[data-test=campaign-valid-to]').setValue('2099-10-01T11:00')
    await wrapper.get('form.coupon-form').trigger('submit')
    expect(wrapper.get('[role=alert]').text()).toContain('失效时间必须晚于生效时间')
    expect(couponApi.createCouponCampaign).not.toHaveBeenCalled()
  })
})
