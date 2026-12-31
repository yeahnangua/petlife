import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRouter, createWebHashHistory } from 'vue-router'

const userApi = vi.hoisted(() => ({
  getWaitlist: vi.fn(),
  rescheduleBooking: vi.fn(),
  joinWaitlist: vi.fn(),
  leaveWaitlist: vi.fn(),
  createBooking: vi.fn()
}))

const publicApi = vi.hoisted(() => ({
  getOpenings: vi.fn(),
  getStoreSlots: vi.fn()
}))

vi.mock('@/api/user', async () => {
  const actual = await vi.importActual('@/api/user')
  return { ...actual, ...userApi }
})

vi.mock('@/api/public', async () => {
  const actual = await vi.importActual('@/api/public')
  return { ...actual, ...publicApi }
})

import {
  activeOffer,
  activeWaiting,
  countdown,
  canJoinWaitlist,
  offerDeadline,
  offerSecondsLeft,
  storeClock,
  waitlistBookingLink,
  waitlistConfirmLink,
  waitlistTime
} from '@/lib/waitlist'
import { useBookingStore } from '@/stores/booking'
import { useWaitlistStore } from '@/stores/waitlist'
import WaitlistView from '@/views/WaitlistView.vue'
import WaitlistMove from '@/components/WaitlistMove.vue'
import RescheduleSheet from '@/components/RescheduleSheet.vue'
import { buildStoreDates } from '@/lib/storeTime'

function utcText(ms) {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ')
}

const entry = {
  id: 7,
  status: 'offered',
  store_id: 'store-1',
  booking_date: '2027-01-03',
  time_slot_id: 't-2',
  slot_label: '11:30',
  start_time: '11:30',
  service_id: 's-001',
  service_title: '基础洗护 · 标准套餐',
  expires_at: '2027-01-02 16:30:00'
}

describe('waitlist timing and lookup helpers', () => {
  it('counts down in Beijing time and builds the confirmation handoff', () => {
    const deadline = Date.parse('2027-01-02T16:30:00Z')
    expect(offerDeadline(entry.expires_at)).toBe(deadline)
    expect(offerDeadline('')).toBeNull()
    expect(offerSecondsLeft(entry.expires_at, deadline - 61000)).toBe(61)
    expect(offerSecondsLeft(entry.expires_at, deadline + 1)).toBe(0)
    expect(countdown(61)).toBe('01:01')
    expect(countdown(-5)).toBe('00:00')
    expect(storeClock(entry.expires_at)).toBe('00:30')
    expect(waitlistTime(entry)).toBe('01/03 11:30')
    expect(waitlistBookingLink(entry)).toEqual({
      path: '/booking/confirm',
      query: {
        service: 's-001', store: 'store-1', date: '2027-01-03',
        slot: 't-2', start: '11:30', waitlist: '7'
      }
    })
    expect(waitlistBookingLink({ ...entry, service_id: '' })).toEqual({ path: '/service' })
  })

  it('matches live offers and waiting entries to one store, date and slot', () => {
    const waiting = { ...entry, id: 8, status: 'waiting' }
    expect(activeOffer([waiting, entry], 'store-1', '2027-01-03', 't-2')).toBe(entry)
    expect(activeOffer([entry], 'store-1', '2027-01-03', 't-1')).toBeNull()
    expect(activeWaiting([entry, waiting], 'store-1', '2027-01-03', 't-2')).toBe(waiting)
  })

  it('offers a service-page handoff only for full slots that have not started or paused', () => {
    const full = { id: 't-2', start: '11:30', available: false, remaining: 0 }
    expect(canJoinWaitlist(full)).toBe(true)
    expect(canJoinWaitlist({ ...full, started: true })).toBe(false)
    expect(canJoinWaitlist({ ...full, paused: true })).toBe(false)
    expect(canJoinWaitlist({ ...full, available: true })).toBe(false)
    expect(waitlistConfirmLink({
      serviceId: 's-001', storeId: 'store-1', date: '2027-01-03', slot: full
    })).toEqual({
      path: '/booking/confirm',
      query: { service: 's-001', store: 'store-1', date: '2027-01-03', slot: 't-2', start: '11:30', join: '1' }
    })
    expect(waitlistConfirmLink({ serviceId: 's-001', storeId: 'store-1', date: '', slot: full }))
      .toEqual({ path: '/service' })
  })
})

describe('booking with a waitlisted seat', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.values(userApi).forEach(mock => mock.mockReset())
    Object.values(publicApi).forEach(mock => mock.mockReset())
  })

  it('ignores outdated queue reads after a refresh or account reset', async () => {
    const waitlist = useWaitlistStore()
    const first = Promise.withResolvers()
    const second = Promise.withResolvers()
    const visit = { store_id: 'store-1', booking_date: entry.booking_date, time_slot_id: 't-3' }
    const snapshot = { list: [entry], booked_slots: [visit] }
    userApi.getWaitlist.mockReturnValueOnce(first.promise).mockResolvedValueOnce(snapshot).mockReturnValueOnce(second.promise)
    const old = waitlist.fetch()
    await waitlist.fetch()
    first.resolve({ list: [] })
    await old
    expect(waitlist.list).toHaveLength(1)
    expect(waitlist.hasBooking('store-1', entry.booking_date, 't-3')).toBe(true)
    expect(waitlist.hasBooking('store-2', entry.booking_date, 't-3')).toBe(false)
    const pending = waitlist.fetch()
    waitlist.$reset()
    second.resolve(snapshot)
    await pending
    expect(waitlist.list).toEqual([])
    expect(waitlist.bookedSlots).toEqual([])
    expect(waitlist.loaded).toBe(false)
  })

  it('isolates the weekly picker from a late full list and a failed return to My Waitlist', async () => {
    const waitlist = useWaitlistStore()
    const pending = Promise.withResolvers()
    userApi.getWaitlist.mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ list: [entry] })
      .mockRejectedValueOnce(new Error('offline'))
    const full = waitlist.fetch()
    await waitlist.fetch('week')
    expect(userApi.getWaitlist).toHaveBeenLastCalledWith({ view: 'week' })
    pending.resolve({ list: [{ ...entry, status: 'cancelled' }] })
    await full
    expect(waitlist.list).toEqual([entry])
    await waitlist.fetch()
    expect(waitlist.list).toEqual([])
    expect(waitlist.loaded).toBe(false)
    expect(waitlist.error).toBe('offline')
  })

  it('keeps extra seats selectable but hides the queue for another booked visit while rescheduling', async () => {
    const booking_date = buildStoreDates()[1].date
    const booking = { id: 'original', booking_date, store_id: entry.store_id, service_id: entry.service_id, time_slot_id: 't-1' }
    const booked_slots = ['t-2', 't-3'].map(time_slot_id => ({ store_id: entry.store_id, booking_date, time_slot_id }))
    userApi.getWaitlist.mockResolvedValue({ list: [], booked_slots })
    publicApi.getStoreSlots.mockResolvedValue({ list: [
      { id: 't-2', label: '11:30', remaining: 0, isAvailable: false },
      { id: 't-3', label: '14:30', remaining: 1, isAvailable: true }
    ] })
    const wrapper = mount(RescheduleSheet, {
      props: { booking }, global: { stubs: { teleport: true, RouterLink: true } }
    })
    try {
      await flushPromises()
      const [full, open] = wrapper.findAll('.move__slots button')
      expect(full.get('small').text()).toBe('已预约')
      expect(full.element.disabled).toBe(true)
      expect(open.get('small').text()).toBe('已预约 · 余 1')
      expect(open.element.disabled).toBe(false)
    } finally {
      wrapper.unmount()
    }
  })

  it.each([false, true])('keeps a reserved slot selectable and sends its waitlist id (paused=%s)', async paused => {
    publicApi.getStoreSlots.mockResolvedValue({
      list: [
        { id: 't-1', label: '10:00', start_time: '10:00', capacity: 3, used: 0, remaining: 3, waiting: 0, isAvailable: true },
        { id: 't-2', label: '11:30', start_time: '11:30', capacity: paused ? 0 : 1, paused, used: 0, remaining: 0, waiting: 1, isAvailable: false }
      ]
    })
    const waitlist = useWaitlistStore()
    waitlist.list = [entry]
    const booking = useBookingStore()
    Object.assign(booking, {
      serviceId: 's-001', storeId: 'store-1', date: '2027-01-03', slotId: 't-2',
      petId: 'pet_001', phone: '13500001111'
    })

    await booking.fetchSlots({ autoSelect: false })
    expect(booking.slotId).toBe('t-2')
    expect(booking.isReady).toBe(true)
    expect(booking.selectedOffer).toMatchObject({ id: 7 })
    expect(booking.timeSlots.find(slot => slot.id === 't-2')).toMatchObject({ available: false, waiting: 1 })

    userApi.createBooking.mockResolvedValue({ booking: { id: 'booking_new', status: 'pendingService', status_label: '待服务' } })
    await booking.submitBooking(undefined)
    expect(userApi.createBooking).toHaveBeenCalledWith(expect.objectContaining({
      waitlist_id: 7, time_slot_id: 't-2', store_id: 'store-1', booking_date: '2027-01-03',
      service_id: 's-001', pet_id: 'pet_001'
    }))

    waitlist.list = []
    booking.slotId = 't-2'
    await booking.fetchSlots({ autoSelect: false })
    expect(booking.slotId).toBeNull()
    expect(booking.error).toBe('原时段已不可约，请重新选择')
    expect(booking.isReady).toBe(false)
  })

  it('refreshes the queue when a slot fills between checking and submitting', async () => {
    publicApi.getStoreSlots.mockResolvedValue({
      list: [{ id: 't-1', label: '10:00', start_time: '10:00', capacity: 3, used: 0, remaining: 3, waiting: 0, isAvailable: true }]
    })
    userApi.getWaitlist.mockResolvedValue({ list: [], offer_minutes: 30 })
    await useWaitlistStore().fetch('week', '7')
    userApi.createBooking.mockRejectedValue(new Error('time slot is full'))
    const booking = useBookingStore()
    Object.assign(booking, {
      serviceId: 's-001', storeId: 'store-1', date: '2027-01-03', slotId: 't-1',
      petId: 'pet_001', phone: '13500001111'
    })
    await booking.fetchSlots({ autoSelect: false })
    await expect(booking.submitBooking(undefined)).rejects.toThrow('time slot is full')
    expect(userApi.getWaitlist).toHaveBeenCalledTimes(2)
    expect(userApi.getWaitlist).toHaveBeenLastCalledWith({ view: 'week', fromWaitlist: '7' })
    expect(booking.slotId).toBeNull()
    expect(booking.error).toBe('该时段刚刚约满，请重新选择时段')
  })

  it('stops a paused reschedule when the hold expires on the server clock and clears the selection on refresh', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    const booking_date = buildStoreDates()[1].date
    const server_time = Date.now() + 120000
    const offer = { ...entry, booking_date, expires_at: utcText(server_time + 2500) }
    userApi.getWaitlist.mockResolvedValueOnce({ list: [offer], server_time }).mockResolvedValue({ list: [] })
    const slot = { id: entry.time_slot_id, label: entry.slot_label, start_time: entry.start_time }
    publicApi.getStoreSlots.mockResolvedValueOnce({ list: [{ ...slot, paused: true, isAvailable: false }] })
      .mockResolvedValue({ list: [{ ...slot, remaining: 1, isAvailable: true }] })
    const booking = { id: 'original', booking_date, store_id: entry.store_id, service_id: entry.service_id, time_slot_id: 't-1' }
    const wrapper = mount(RescheduleSheet, {
      props: { booking }, global: { stubs: { teleport: true, RouterLink: true } }
    })
    try {
      await flushPromises()
      await wrapper.get('.move__slots button').trigger('click')
      const submit = wrapper.get('.button-primary')
      expect(submit.element.disabled).toBe(false)
      await vi.advanceTimersByTimeAsync(3000)
      expect(submit.element.disabled).toBe(true)
      expect(wrapper.text()).toContain('保留已到期')
      await wrapper.get('.move__tools button').trigger('click')
      await flushPromises()
      expect(submit.element.disabled).toBe(true)
      expect(userApi.rescheduleBooking).not.toHaveBeenCalled()
      await wrapper.get('.move__slots button').trigger('click')
      userApi.rescheduleBooking.mockResolvedValue({ booking: { ...booking, time_slot_id: slot.id } })
      await submit.trigger('click')
      expect(userApi.rescheduleBooking).toHaveBeenCalledWith(booking.id, {
        booking_date, time_slot_id: slot.id, previous_date: booking_date, previous_slot_id: 't-1',
        confirmation: { slot: slot.label, start: slot.start_time }
      })
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })
})

describe('My waitlist page', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.values(userApi).forEach(mock => mock.mockReset())
  })

  it('requires an explicit choice among visits and never changes it silently after a refresh', async () => {
    const visit = {
      id: 'first', booking_date: '2027-01-02', time_slot_id: 't-1', start_time: '10:00',
      scheduled_at: '2027-01-02 10:00', booking_no: 'BK1', pet_name: '团子', service_title: '基础洗护'
    }
    const other = { ...visit, id: 'other', pet_name: '毛球', booking_no: 'BK2' }
    const offer = { ...entry, reschedule_options: [visit, other] }
    const wrapper = mount(WaitlistMove, {
      props: { entry: offer, current: offer, seconds: 90 }, global: { stubs: { teleport: true } }
    })
    const submit = wrapper.get('.button-primary')
    expect(submit.element.disabled).toBe(true)
    await wrapper.findAll('.transfer__choices button')[1].trigger('click')
    await wrapper.setProps({ current: { ...offer, reschedule_options: [other, visit] } })
    expect(submit.element.disabled).toBe(false)
    await wrapper.setProps({ current: { ...offer, reschedule_options: [visit, { ...other, start_time: '10:15' }] } })
    expect(submit.element.disabled).toBe(true)
    expect(wrapper.get('[role=alert]').text()).toContain('已变化')
    await wrapper.setProps({ current: offer, seconds: 0 })
    expect(submit.element.disabled).toBe(true)
    expect(wrapper.emitted('confirm')).toBeUndefined()
    await wrapper.setProps({ seconds: 30 })
    await submit.trigger('click')
    expect(wrapper.emitted('confirm')).toEqual([[other]])
    wrapper.unmount()
  })

  it('shows reserved seats with a countdown, queue positions and history', async () => {
    const deadline = Date.now() + 20 * 60000
    const offered = { ...entry, id: 11, status_label: '名额已保留', store_name: 'PetLife 生活馆 · 静安寺店', expires_at: utcText(deadline) }
    const waiting = { ...entry, id: 12, status: 'waiting', status_label: '候补中', position: 2, expires_at: '', store_name: offered.store_name }
    const history = {
      ...entry, id: 13, status: 'booked', status_label: '已预约', booking_id: 'booking_9',
      expires_at: '', store_name: offered.store_name, created_at: '2026-01-01 00:00:00', closed_at: '2027-01-02 16:05:00'
    }
    const older = Array.from({ length: 9 }, (_, index) => ({
      ...history, id: 10 - index, status: 'expired', status_label: '已过期', booking_id: '', closed_at: null
    }))
    userApi.getWaitlist.mockResolvedValue({ list: [offered, waiting, history, ...older], offer_minutes: 30 })
    userApi.leaveWaitlist.mockResolvedValue({ entry: { ...offered, status: 'cancelled' } })

    const router = createRouter({
      history: createWebHashHistory(),
      routes: [
        { path: '/waitlist', component: WaitlistView },
        { path: '/:pathMatch(.*)*', component: { template: '<div />' } }
      ]
    })
    router.push('/waitlist')
    await router.isReady()
    const cached = useWaitlistStore()
    cached.loaded = true
    cached.list = [{ ...waiting, position: 3 }]
    const wrapper = mount(WaitlistView, { global: { plugins: [router], stubs: { ConfirmDialog: true } } })
    expect(wrapper.find('.waitlist__rank').exists()).toBe(false)
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('为你保留的名额')
    expect(text).toContain('候补成功')
    expect(text).toMatch(/\d\d:\d\d/)
    expect(text).toContain('候补中')
    expect(text).toContain('第 2 位')
    expect(text).toContain('最近记录')
    expect(wrapper.get('.waitlist__actions a').attributes('href')).toContain('waitlist=11')
    expect(wrapper.get('.waitlist__history a').attributes('href')).toContain('/bookings/booking_9')
    expect(wrapper.get('.waitlist__history li').text()).toContain('原候补 01/03 11:30')
    expect(wrapper.get('.waitlist__history li').text()).toContain('2027-01-03 00:05 结束')
    expect(wrapper.findAll('.waitlist__history li')[1].text()).not.toContain('结束')
    expect(wrapper.findAll('.waitlist__history li')).toHaveLength(8)
    const more = wrapper.get('button[aria-controls="waitlist-records"]')
    await more.trigger('click')
    expect(more.attributes('aria-expanded')).toBe('true')
    expect(wrapper.findAll('.waitlist__history li')).toHaveLength(10)
    await more.trigger('click')
    expect(wrapper.findAll('.waitlist__history li')).toHaveLength(8)

    publicApi.getOpenings.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
      dates: ['2027-01-03'], stores: [{ id: entry.store_id, days: [[{ id: 't-1', start: '10:00', remaining: 2 }]] }]
    })
    await wrapper.get('.waitlist__toggle').trigger('click')
    await flushPromises()
    expect(wrapper.get('.alternatives').text()).toContain('暂时无法获取余量')
    await wrapper.get('.alternatives button').trigger('click')
    await flushPromises()
    const alternative = wrapper.get('.alternatives a')
    expect(alternative.text()).toContain('余 2 位')
    expect(alternative.attributes('href')).toContain('fromWaitlist=12')
    expect(alternative.attributes('href')).toContain('slot=t-1')

    await wrapper.findAll('button').find(button => button.text() === '放弃名额').trigger('click')
    expect(userApi.leaveWaitlist).not.toHaveBeenCalled()
    wrapper.getComponent({ name: 'ConfirmDialog' }).vm.$emit('confirm')
    await flushPromises()
    expect(userApi.leaveWaitlist).toHaveBeenCalledWith(11, 'offered')
    expect(wrapper.text()).toContain('已放弃保留的名额')
    wrapper.unmount()
  })

  it('locates the requested record after retry, respects collapse on refresh and handles a different link', async () => {
    const records = Array.from({ length: 10 }, (_, index) => ({
      ...entry, id: 10 - index, status: 'expired', status_label: '已过期', store_name: '门店' + (10 - index)
    }))
    userApi.getWaitlist.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ list: records })
    const router = createRouter({ history: createWebHashHistory(), routes: [{ path: '/waitlist', component: WaitlistView }] })
    await router.push('/waitlist?entry=1')
    const wrapper = mount(WaitlistView, { attachTo: document.body, global: { plugins: [router] } })
    try {
      await flushPromises()
      expect(wrapper.text()).not.toContain('找不到这条候补记录')
      const refresh = wrapper.get('.waitlist__head button')
      await refresh.trigger('click')
      await flushPromises()
      expect(userApi.getWaitlist).toHaveBeenLastCalledWith({ view: 'all', fromWaitlist: '1' })
      const current = () => wrapper.get('li[aria-current="true"]')
      expect(current().text()).toContain('门店1')
      expect(current().element).toBe(document.activeElement)
      expect(wrapper.findAll('.waitlist__history li')).toHaveLength(10)
      await wrapper.get('button[aria-controls="waitlist-records"]').trigger('click')
      refresh.element.focus()
      await refresh.trigger('click')
      await flushPromises()
      expect(wrapper.findAll('.waitlist__history li')).toHaveLength(8)
      expect(document.activeElement).toBe(refresh.element)
      await router.push('/waitlist?entry=6')
      await flushPromises()
      expect(current().text()).toContain('门店6')
      expect(current().element).toBe(document.activeElement)
      await router.push('/waitlist?entry=999')
      await flushPromises()
      expect(wrapper.text()).toContain('找不到这条候补记录')
      expect(wrapper.find('[aria-current="true"]').exists()).toBe(false)
      await router.push('/waitlist?entry=1&entry=2')
      await flushPromises()
      expect(userApi.getWaitlist).toHaveBeenLastCalledWith(undefined)
      expect(wrapper.text()).not.toContain('找不到这条候补记录')
    } finally {
      wrapper.unmount()
    }
  })
})
