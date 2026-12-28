import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRouter, createWebHashHistory } from 'vue-router'

const userApi = vi.hoisted(() => ({
  getProfile: vi.fn(),
  setPreferredPet: vi.fn(),
  updateProfile: vi.fn(),
  getPets: vi.fn(),
  createPet: vi.fn(),
  updatePet: vi.fn(),
  deletePet: vi.fn(),
  createBooking: vi.fn(),
  getCoupons: vi.fn(),
  getBookings: vi.fn(),
  getBookingDetail: vi.fn(),
  cancelBooking: vi.fn(),
  getOrders: vi.fn()
}))

const publicApi = vi.hoisted(() => ({
  getStoreSlots: vi.fn()
}))

vi.mock('@/api/user', async () => {
  const actual = await vi.importActual('@/api/user')
  return {
    ...actual,
    ...userApi
  }
})

vi.mock('@/api/public', async () => {
  const actual = await vi.importActual('@/api/public')
  return {
    ...actual,
    ...publicApi
  }
})

import { useProfileStore } from '@/stores/profile'
import { useBookingStore } from '@/stores/booking'
import { useAccountStore } from '@/stores/account'
import OrderListView from '@/views/OrderListView.vue'

function createTestRouter() {
  const router = createRouter({
    history: createWebHashHistory(),
    routes: [{ path: '/orders', component: OrderListView }]
  })

  router.push('/orders')
  return router
}

describe('profile and booking flow', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.values(userApi).forEach((mock) => mock.mockReset())
    Object.values(publicApi).forEach((mock) => mock.mockReset())
  })

  it('keeps independent member and pet reads, retries only the failed part and ignores outdated responses', async () => {
    const store = useProfileStore()
    const old = Promise.withResolvers()
    const member = Promise.withResolvers()
    userApi.getProfile.mockReturnValueOnce(member.promise)
    userApi.getPets.mockReturnValueOnce(old.promise).mockRejectedValueOnce(new Error('档案服务暂不可用'))
    const first = store.fetchProfile()
    const stale = store.fetchPets()
    await store.fetchPets()
    expect(store.profileLoading).toBe(true)
    expect(store.petsLoading).toBe(false)
    member.resolve({ profile: { id: 'u1', nickname: '主账号' } })
    old.resolve({ list: [{ id: 'old' }] })
    await Promise.all([first, stale])
    expect(store.petsError).toBe('档案服务暂不可用')
    expect(store.profileError).toBe('')
    expect(store.pets).toEqual([])
    userApi.getPets.mockResolvedValueOnce({ list: [{ id: 'p1', type: 'dog' }], preferred_pet: { id: 'p1', type: 'dog' } })
    await store.fetchPets()
    expect(userApi.getProfile).toHaveBeenCalledTimes(1)
    expect(store.activePetType).toBe('dog')
    expect(store.petsError).toBe('')
    userApi.setPreferredPet.mockResolvedValueOnce({ preferred_pet: null })
    await store.preferPet(null)
    expect(userApi.setPreferredPet).toHaveBeenCalledWith(null, 'p1')
    expect(store.preferredPetId).toBeNull()
  })

  it('invalidates older profile reads on save and does not apply late writes to a new session', async () => {
    const store = useProfileStore()
    const old = Promise.withResolvers()
    userApi.getProfile.mockReturnValueOnce(old.promise)
    const load = store.fetchProfile()
    userApi.updateProfile.mockResolvedValueOnce({ profile: { revision: 2, nickname: '新版' } })
    await store.updateProfile({ revision: 1, nickname: '新版' })
    old.resolve({ profile: { nickname: '旧版' } })
    await load
    expect(store.profile.nickname).toBe('新版')
    expect(userApi.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ revision: 1 }))
    const write = Promise.withResolvers()
    userApi.updateProfile.mockReturnValueOnce(write.promise)
    const saving = store.updateProfile({ revision: 2, nickname: '其他账号' })
    store.$reset()
    write.resolve({ profile: { nickname: '其他账号' } })
    await expect(saving).rejects.toThrow('登录状态已变化')
    expect(store.profile).toBeNull()
    expect(store.saveError).toBe('')
  })

  it('loads the real profile and pets into the profile store', async () => {
    userApi.getProfile.mockResolvedValue({
      profile: {
        id: 'u_demo_001',
        nickname: '拾柒',
        phone: '135 **** 2788',
        avatar_url: 'https://example.com/avatar.jpg',
        member_level: 'PetLife · 挚友会员',
        points: 1260,
        join_date: '2024-02',
        coupon_count: 0,
        stats: {
          order_count: 18,
          service_count: 7,
          saved_amount: 0
        }
      }
    })
    userApi.getPets.mockResolvedValue({
      list: [
        {
          id: 'pet_001',
          name: '橘子',
          type: 'cat',
          breed: '中华田园猫 · 橘猫',
          gender: 'male',
          birthday: '2023-06-12',
          weight: 5.2,
          neutered: true,
          allergies: ['牛肉'],
          preferences: ['洗护清洁'],
          avatar_url: 'https://example.com/pet.jpg',
          color: '#D97757'
        }
      ]
    })

    const store = useProfileStore()
    await store.fetchProfile()
    await store.fetchPets()

    expect(store.profile).toMatchObject({
      nickname: '拾柒',
      level: 'PetLife · 挚友会员'
    })
    expect(store.pets[0]).toMatchObject({
      id: 'pet_001',
      avatar: 'https://example.com/pet.jpg',
      allergies: ['牛肉']
    })
  })

  it('creates, updates, and deletes pets through the real pet apis', async () => {
    userApi.getPets.mockResolvedValue({ list: [] })
    userApi.createPet.mockResolvedValue({
      item: {
        id: 'pet_003',
        name: 'Mocha',
        type: 'dog',
        breed: '比熊犬',
        gender: 'male',
        birthday: '2022-02-14',
        weight: 6.5,
        neutered: false,
        allergies: ['鸡肉'],
        preferences: ['精致美容'],
        avatar_url: 'https://example.com/mocha.jpg',
        color: '#B58463'
      }
    })
    userApi.updatePet.mockResolvedValue({
      item: {
        id: 'pet_003',
        name: 'Mocha',
        type: 'dog',
        breed: '比熊犬',
        gender: 'male',
        birthday: '2022-02-14',
        weight: 6.8,
        neutered: true,
        allergies: [],
        preferences: ['短期寄养'],
        avatar_url: 'https://example.com/mocha.jpg',
        color: '#B58463'
      }
    })
    userApi.deletePet.mockResolvedValue({ removed: true })

    const store = useProfileStore()
    await store.fetchPets()

    await store.createPet({
      name: 'Mocha',
      type: 'dog',
      breed: '比熊犬',
      gender: 'male',
      birthday: '2022-02-14',
      weight: 6.5,
      neutered: false,
      allergies: ['鸡肉'],
      preferences: ['精致美容'],
      avatar: 'https://example.com/mocha.jpg',
      color: '#B58463'
    })

    expect(userApi.createPet).toHaveBeenCalledWith(expect.objectContaining({
      avatar_url: 'https://example.com/mocha.jpg'
    }))
    expect(store.pets[0].id).toBe('pet_003')

    await store.updatePet('pet_003', {
      name: 'Mocha',
      type: 'dog',
      breed: '比熊犬',
      gender: 'male',
      birthday: '2022-02-14',
      weight: 6.8,
      neutered: true,
      allergies: [],
      preferences: ['短期寄养'],
      avatar: 'https://example.com/mocha.jpg',
      color: '#B58463'
    })

    expect(userApi.updatePet).toHaveBeenCalledWith('pet_003', expect.objectContaining({
      weight: 6.8,
      neutered: true
    }))
    expect(store.pets[0].weight).toBe(6.8)

    await store.deletePet('pet_003', 2)
    expect(userApi.deletePet).toHaveBeenCalledWith('pet_003', 2)
    expect(store.pets).toHaveLength(0)
  })

  it('creates and cancels bookings through the booking store', async () => {
    publicApi.getStoreSlots.mockResolvedValue({
      list: [
        { id: 't-1', label: '10:00', capacity: 3, used: 0, remaining: 3, isAvailable: true }
      ]
    })
    userApi.createBooking.mockResolvedValue({
      booking: {
        id: 'booking_002',
        booking_no: 'BK20260422001',
        status: 'pendingService',
        status_label: '待服务',
        created_at: '2026-04-21 18:20',
        booking_date: '2026-04-22',
        service_title_snapshot: '基础洗护 · 标准套餐',
        service_cover_snapshot: 'https://example.com/service.jpg',
        service_price_snapshot: 108,
        pet_name_snapshot: '橘子',
        pet_avatar_snapshot: 'https://example.com/pet.jpg',
        store_name_snapshot: 'PetLife 生活馆 · 静安寺店',
        time_slot_label_snapshot: '10:00', time_slot_id: 't-1', start_time: '10:00',
        contact_phone: '13527882788',
        note: '猫咪比较敏感'
      }
    })
    userApi.cancelBooking.mockResolvedValue({
      booking: {
        id: 'booking_002',
        booking_no: 'BK20260422001',
        status: 'cancelled',
        status_label: '已取消',
        created_at: '2026-04-21 18:20',
        booking_date: '2026-04-22',
        service_title_snapshot: '基础洗护 · 标准套餐',
        service_cover_snapshot: 'https://example.com/service.jpg',
        service_price_snapshot: 108,
        pet_name_snapshot: '橘子',
        pet_avatar_snapshot: 'https://example.com/pet.jpg',
        store_name_snapshot: 'PetLife 生活馆 · 静安寺店',
        time_slot_label_snapshot: '10:00'
      }
    })

    const store = useBookingStore()
    store.prepareFromService({
      id: 's-001',
      title: '基础洗护 · 标准套餐',
      cover: 'https://example.com/service.jpg',
      duration: 60,
      memberPrice: 108,
      storeOptions: [
        { id: 'store-1', name: 'PetLife 生活馆 · 静安寺店', address: '静安区南京西路 188 号' }
      ],
      timeSlots: [],
      dateOptions: [{ date: '2026-04-22', label: '明天', weekday: '周三' }]
    }, {
      date: '2026-04-22',
      storeId: 'store-1'
    })

    await store.fetchSlots()
    store.setPet('pet_001')
    store.setSlot('t-1')
    store.selectedCouponId = 'uc_service_001'
    store.phone = '13527882788'
    store.note = '猫咪比较敏感'

    const createdBooking = await store.submitBooking()

    expect(userApi.createBooking).toHaveBeenCalledWith({
      request_id: expect.any(String),
      pet_id: 'pet_001',
      service_id: 's-001',
      store_id: 'store-1',
      time_slot_id: 't-1',
      booking_date: '2026-04-22',
      contact_phone: '13527882788',
      coupon_id: 'uc_service_001',
      note: '猫咪比较敏感'
    })
    expect(createdBooking).toMatchObject({
      id: 'booking_002',
      statusLabel: '待服务'
    })

    const cancelledBooking = await store.cancelBooking('booking_002')
    expect(userApi.cancelBooking).toHaveBeenCalledWith('booking_002', { date: '2026-04-22', slot: 't-1', start: '10:00' })
    expect(cancelledBooking.status).toBe('cancelled')
  })

  it('shows product orders and service bookings in separate tabs on the order list page', async () => {
    userApi.getOrders.mockResolvedValue({
      list: [
        {
          id: 'order_001',
          order_no: 'PO20260402013',
          status: 'completed',
          status_label: '已完成',
          created_at: '2026-04-02 12:08',
          total_amount: 248,
          item_count: 1,
          receiver_region_snapshot: '上海市 静安区 南京西路街道',
          receiver_address_snapshot: '梅园里小区 12 号 3B 室',
          items: [
            {
              product_id: 'p-001',
              product_title_snapshot: '鲜肉全价猫粮',
              product_cover_snapshot: 'https://example.com/product.jpg',
              spec_label_snapshot: '3kg · 鸡肉',
              quantity: 1,
              unit_price_snapshot: 248,
              line_total: 248
            }
          ]
        }
      ]
    })
    userApi.getBookings.mockResolvedValue({
      list: [
        {
          id: 'booking_001',
          booking_no: 'BK20260410002',
          status: 'pendingService',
          status_label: '待服务',
          created_at: '2026-04-19 17:12',
          booking_date: '2026-04-22',
          service_title_snapshot: '基础洗护 · 标准套餐',
          service_cover_snapshot: 'https://example.com/service.jpg',
          service_price_snapshot: 108,
          pet_name_snapshot: '橘子',
          pet_avatar_snapshot: 'https://example.com/pet.jpg',
          store_name_snapshot: 'PetLife 生活馆 · 静安寺店',
          time_slot_label_snapshot: '11:30'
        }
      ]
    })

    const accountStore = useAccountStore()
    const router = createTestRouter()
    await router.isReady()

    const wrapper = mount(OrderListView, {
      global: {
        plugins: [router]
      }
    })

    await accountStore.fetchOrdersAndBookings()
    await flushPromises()

    expect(wrapper.text()).toContain('鲜肉全价猫粮')

    const serviceTab = wrapper.findAll('.orders__tab').find((button) => button.text().includes('服务预约'))
    await serviceTab.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('基础洗护 · 标准套餐')
    expect(wrapper.text()).toContain('待服务')
  })

  it('keeps the newest store/date slots when requests finish in reverse order', async () => {
    const store = useBookingStore()
    store.prepareFromService({ id: 's-001', storeOptions: [{ id: 'a' }] })
    const slow = Promise.withResolvers()
    publicApi.getStoreSlots.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({
      list: [{ id: 'new', label: '14:00', isAvailable: true }]
    })
    const oldRequest = store.setDate('2027-01-02')
    await store.setStore('b')
    slow.resolve({ list: [{ id: 'old', label: '10:00', isAvailable: true }] })
    await oldRequest
    expect(store.timeSlots.map(slot => slot.id)).toEqual(['new'])
    expect(store.slotId).toBeNull()
    expect(store.storeId).toBe('b')
    expect(store.loading).toBe(false)
    expect(store.phone).toBe('')
  })

  it('checks the current week and requires a new time after switching days or branches', async () => {
    const store = useBookingStore()
    store.prepareFromService({ id: 's-001', storeOptions: [{ id: 'a' }, { id: 'b' }] }, {
      date: '2027-01-01', slotId: 't-1'
    })
    publicApi.getStoreSlots.mockResolvedValue({
      list: [{ id: 't-1', start_time: '10:00', isAvailable: true }],
      week: [{ date: '2027-01-01', remaining: 3 }, { date: '2027-01-02', remaining: 1 }]
    })
    await store.fetchSlots()
    expect(store.dateOptions[1]).toMatchObject({ label: '明天', remaining: 1 })
    expect(store.slotId).toBe('t-1')
    await store.setDate('2027-01-02')
    expect(store.slotId).toBeNull()
    store.setSlot('t-1')
    await store.setStore('b')
    expect(store.slotId).toBeNull()
    expect(publicApi.getStoreSlots).toHaveBeenLastCalledWith('b', { serviceId: 's-001', date: '2027-01-02', week: 1 })
  })

  it('rejects a shifted start after a pet edit and drops expired dates at midnight', async () => {
    const store = useBookingStore()
    store.prepareFromService({
      id: 's-001', storeOptions: [{ id: 'a' }], timeSlots: [{ id: 't-1', start: '10:00', available: true }]
    }, { date: '2027-01-01' })
    const list = [{ id: 't-1', start_time: '10:15', isAvailable: true }]
    publicApi.getStoreSlots.mockResolvedValueOnce({ list }).mockResolvedValueOnce({
      list, week: [{ date: '2027-01-02', remaining: 2 }]
    })
    await store.fetchSlots({ autoSelect: false })
    expect(store.slotId).toBeNull()
    expect(store.error).toContain('已变化')
    store.setSlot('t-1')
    await store.fetchSlots()
    expect(store.date).toBeNull()
    expect(store.slotId).toBeNull()
    expect(store.timeSlots).toEqual([])
    expect(store.error).toContain('过期')
    expect(store.dateOptions[0]).toMatchObject({ label: '今天', date: '2027-01-02' })
  })

  it('refreshes slots and clears the selection when a slot starts during submission', async () => {
    const store = useBookingStore()
    store.prepareFromService({
      id: 's-001',
      storeOptions: [{ id: 'store-1' }],
      timeSlots: [{ id: 't-1', label: '10:00', available: true }]
    })
    store.setPet('pet_001')
    store.phone = '13527882788'
    userApi.createBooking.mockRejectedValue(new Error('time slot has started'))
    publicApi.getStoreSlots.mockResolvedValue({
      list: [{ id: 't-1', label: '10:00', isAvailable: false, remaining: 2 }]
    })

    await expect(store.submitBooking()).rejects.toThrow('time slot has started')

    expect(publicApi.getStoreSlots).toHaveBeenCalled()
    expect(store.slotId).toBeNull()
    expect(store.error).toBe('该时段已经开始，请重新选择时段')
  })
})
