import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { bestSaving, betterOffer, nextThreshold } from '@/lib/couponChoice'
import { useCouponStore } from '@/stores/coupons'
import CheckoutCoupons from '@/components/CheckoutCoupons.vue'
import { getCoupons, claimCoupon } from '@/api/user'

vi.mock('@/api/user', () => ({ getCoupons: vi.fn(), claimCoupon: vi.fn() }))

const deal = { id: 'deal', amount: 50, targetType: 'product', validTo: '2027-12-01', minOrderAmount: 30 }
const owned = { id: 'old', name: '会员券', status: 'available', available: true, discount_amount: 10 }
const offer = { id: 'more', name: '主粮券', target_type: 'product', discount_amount: 20 }
beforeEach(() => {
  vi.resetAllMocks()
  setActivePinia(createPinia())
})

it('prioritizes effective savings then expiry, and ignores offers below minimum spend or for other businesses', () => {
  const early = { ...deal, amount: 40, validTo: '2027-11-30' }
  expect(bestSaving([deal, early], 40)).toBe(early)
  expect(bestSaving([early, deal], 41)).toBe(deal)
  expect(bestSaving([deal], 25)).toBeNull()
  expect(betterOffer([deal], 'service', 60)).toBeNull()
  expect(betterOffer([{ ...deal, targetType: 'universal' }], 'service', 20)).toBeNull()
  expect(betterOffer([deal], 'product', 40, early)).toBeNull()
  expect(betterOffer([deal], 'product', 41, early)).toBe(deal)
  expect(nextThreshold([deal, { ...deal, minOrderAmount: 20, amount: 10 }], 15, { amount: 11 })).toBe(deal)
})

async function mountCoupon() {
  const store = useCouponStore()
  getCoupons.mockResolvedValueOnce({ list: [owned], offers: [offer] })
  await store.fetchCoupons()
  const wrapper = mount(CheckoutCoupons, { props: { subtotal: 30, target: 'product', modelValue: 'old' } })
  return { wrapper, store }
}

it('keeps the previous coupon on a lost claim race and avoids silently changing the selected discount', async () => {
  const { wrapper } = await mountCoupon()
  claimCoupon.mockRejectedValueOnce(Object.assign(new Error('已领完'), { status: 409 }))
  getCoupons.mockResolvedValueOnce({ list: [owned], offers: [] })
  await wrapper.get('.offer button').trigger('click')
  await flushPromises()
  expect(wrapper.get('[role=alert]').text()).toContain('已领完')
  expect(wrapper.find('.offer').exists()).toBe(false)
  expect(wrapper.get('input:checked').element.value).toBe('old')
  expect(wrapper.emitted('update:pending')).toEqual([[true], [false]])
  expect(getCoupons).toHaveBeenLastCalledWith({ target: 'product', subtotal: 30, offers: 1 })
  wrapper.unmount()
})

it('never applies a ticket from another page when a claim finishes after leaving checkout', async () => {
  const { wrapper, store } = await mountCoupon()
  const deferred = Promise.withResolvers()
  claimCoupon.mockReturnValueOnce(deferred.promise)
  await wrapper.get('.offer button').trigger('click')
  wrapper.unmount()
  getCoupons.mockResolvedValueOnce({ list: [] })
  await store.fetchCoupons({ target: 'service' })
  deferred.resolve({ item: { id: 'new' } })
  await flushPromises()
  expect(getCoupons).toHaveBeenCalledTimes(2)
  expect(store.items).toEqual([])
})

it('handles a failed wallet refresh after claiming and only allows available tickets on retry', async () => {
  const { wrapper } = await mountCoupon()
  claimCoupon.mockResolvedValueOnce({ item: { id: 'new' } })
  getCoupons.mockRejectedValueOnce(new Error('无法加载'))
  await wrapper.get('.offer button').trigger('click')
  await flushPromises()
  expect(wrapper.text()).toContain('已领券，暂未能选用')
  expect(wrapper.emitted('update:modelValue')).toEqual([['']])
  getCoupons.mockResolvedValueOnce({ list: [{ ...owned, id: 'new', discount_amount: 100 }] })
  await wrapper.get('[role=alert] button').trigger('click')
  await flushPromises()
  expect(wrapper.get('.value').text()).toBe('−¥30')
  wrapper.unmount()
})
