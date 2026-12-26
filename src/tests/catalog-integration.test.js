import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const publicApi = vi.hoisted(() => ({
  getCategories: vi.fn(),
  getProducts: vi.fn(),
  getProductDetail: vi.fn(),
  getServices: vi.fn(),
  getServiceDetail: vi.fn(),
  getStores: vi.fn(),
  getStoreSlots: vi.fn()
}))

vi.mock('@/api/public', () => publicApi)

import { useCatalogStore } from '@/stores/catalog'

describe('catalog integration', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.values(publicApi).forEach((mock) => mock.mockReset())
  })

  it('loads categories, featured products, and featured services for the home page', async () => {
    publicApi.getCategories.mockResolvedValue({
      list: [
        { id: 'cat-food', name: '主粮', slug: 'food', pet_type: 'cat', cover_url: 'https://example.com/cat-food.jpg' },
        { id: 'all-travel', name: '出行', slug: 'travel', pet_type: 'all', cover_url: 'https://example.com/travel.jpg' }
      ]
    })
    publicApi.getProducts.mockResolvedValue({
      list: [
        {
          id: 'p-001',
          category_id: 'cat-food',
          category_slug: 'food',
          title: '鲜肉全价猫粮',
          subtitle: '低敏冷鲜配方 · 成猫通用',
          pet_type: 'cat',
          price: 268,
          member_price: 248,
          original_price: 298,
          stock_status: 'inStock',
          badge: '热卖',
          tags: ['低敏'],
          specs: [{ group: '规格', options: ['3kg'] }],
          summary: ['鲜肉含量 70%'],
          suitable_text: '适合 1-8 岁成猫 / 全品种',
          cover_url: 'https://example.com/product.jpg',
          rating: 4.9,
          review_count: 1283,
          sold_count: 12800
        }
      ],
      pagination: { page: 1, pageSize: 8, total: 1, totalPages: 1 }
    })
    publicApi.getServices.mockResolvedValue({
      list: [
        {
          id: 's-001',
          title: '基础洗护 · 标准套餐',
          subtitle: '门店 60 分钟基础洁净护理',
          pet_type: 'all',
          price: 128,
          member_price: 108,
          original_price: 158,
          duration_minutes: 60,
          badge: '热门',
          highlights: ['基础洗护'],
          summary: ['短毛猫'],
          notice: ['请提前 10 分钟到店'],
          cover_url: 'https://example.com/service.jpg',
          rating: 4.8,
          review_count: 612
        }
      ],
      pagination: { page: 1, pageSize: 4, total: 1, totalPages: 1 }
    })

    const store = useCatalogStore()
    await store.fetchHomeData('cat')

    expect(publicApi.getProducts).toHaveBeenCalledWith({ petType: 'cat', page: 1, pageSize: 8, sort: 'popular' })
    expect(publicApi.getServices).toHaveBeenCalledWith({ petType: 'cat', page: 1, pageSize: 4 })
    expect(store.categories).toHaveLength(2)
    expect(store.homeProducts[0]).toMatchObject({
      id: 'p-001',
      category: 'food',
      memberPrice: 248
    })
    expect(store.homeServices[0]).toMatchObject({
      id: 's-001',
      duration: 60,
      includes: ['基础洗护']
    })
  })

  it('keeps home products visible during a service or category outage', async () => {
    publicApi.getCategories.mockRejectedValue(new Error('offline'))
    publicApi.getServices.mockRejectedValue(new Error('offline'))
    publicApi.getProducts.mockResolvedValue({ list: [{ id: 'p-1' }] })
    const store = useCatalogStore()
    await store.fetchHomeData('dog')
    expect(store.error.home).toBe('')
    expect(store.homeProducts[0].id).toBe('p-1')
    expect(store.homeServices).toEqual([])
  })

  it('supports product list filters and pagination', async () => {
    publicApi.getCategories.mockResolvedValue({
      list: [
        { id: 'cat-snack', name: '零食', slug: 'snack', pet_type: 'cat', cover_url: 'https://example.com/snack-cover.jpg' }
      ]
    })
    publicApi.getProducts.mockResolvedValue({
      list: [
        {
          id: 'p-002',
          category_id: 'cat-snack',
          category_slug: 'snack',
          title: '冻干鸡肉小食',
          subtitle: '原切冻干 · 适口性拉满',
          pet_type: 'cat',
          price: 58,
          member_price: 52,
          original_price: 68,
          stock_status: 'inStock',
          badge: '人气',
          tags: ['冻干'],
          specs: [{ group: '规格', options: ['120g'] }],
          summary: ['高蛋白'],
          suitable_text: '适合全阶段猫咪',
          cover_url: 'https://example.com/snack.jpg',
          rating: 4.8,
          review_count: 512,
          sold_count: 5300
        }
      ],
      pagination: { page: 2, pageSize: 1, total: 3, totalPages: 3 }
    })

    const store = useCatalogStore()
    await store.fetchProductList({
      petType: 'cat',
      categoryId: 'cat-snack',
      keyword: '鸡肉',
      page: 2,
      pageSize: 1
    })

    expect(publicApi.getProducts).toHaveBeenCalledWith({
      petType: 'cat',
      categoryId: 'cat-snack',
      keyword: '鸡肉',
      page: 2,
      pageSize: 1
    })
    expect(store.productFilters).toEqual({
      petType: 'cat',
      categoryId: 'cat-snack',
      keyword: '鸡肉',
      page: 2,
      pageSize: 1
    })
    expect(store.productPagination).toEqual({ page: 2, pageSize: 1, total: 3, totalPages: 3 })
    expect(store.productList[0]).toMatchObject({
      id: 'p-002',
      category: 'snack',
      memberPrice: 52
    })
  })

  it('loads visual search product candidates from the public catalog', async () => {
    publicApi.getProducts.mockResolvedValue({
      list: [
        {
          id: 'p-visual',
          category_id: 'cat-food',
          category_slug: 'food',
          title: '后台更新主图商品',
          subtitle: '用于以图搜商品',
          pet_type: 'cat',
          price: 268,
          member_price: 248,
          original_price: 298,
          stock_status: 'inStock',
          badge: '热卖',
          tags: ['低敏'],
          specs: [],
          summary: [],
          suitable_text: '适合成猫',
          cover_url: '/uploads/2026/04/product-updated.png',
          rating: 4.9,
          review_count: 1283,
          sold_count: 12800
        }
      ],
      pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 }
    })

    const store = useCatalogStore()
    await store.fetchVisualSearchProducts()

    expect(publicApi.getProducts).toHaveBeenCalledWith({ page: 1, pageSize: 100 })
    expect(store.visualSearchProducts).toEqual([
      expect.objectContaining({
        id: 'p-visual',
        cover: '/uploads/2026/04/product-updated.png'
      })
    ])
  })

  it('loads product detail with images and specs intact', async () => {
    publicApi.getProductDetail.mockResolvedValue({
      item: {
        id: 'p-001',
        category_id: 'cat-food',
        category_slug: 'food',
        title: '鲜肉全价猫粮',
        subtitle: '低敏冷鲜配方 · 成猫通用',
        pet_type: 'cat',
        price: 268,
        member_price: 248,
        original_price: 298,
        stock_status: 'inStock',
        badge: '热卖',
        tags: ['低敏'],
        specs: [
          { group: '规格', options: ['1.5kg', '3kg'] },
          { group: '口味', options: ['鸡肉', '三文鱼'] }
        ],
        summary: ['鲜肉含量 70%'],
        suitable_text: '适合 1-8 岁成猫 / 全品种',
        cover_url: 'https://example.com/product.jpg',
        rating: 4.9,
        review_count: 1283,
        sold_count: 12800,
        product_images: [
          { image_url: 'https://example.com/1.jpg' },
          { image_url: 'https://example.com/2.jpg' }
        ]
      }
    })
    publicApi.getProducts.mockResolvedValue({
      list: [],
      pagination: { page: 1, pageSize: 4, total: 0, totalPages: 0 }
    })

    const store = useCatalogStore()
    await store.fetchProductDetail('p-001')

    expect(store.currentProduct).toMatchObject({
      id: 'p-001',
      images: ['https://example.com/1.jpg', 'https://example.com/2.jpg']
    })
    expect(store.currentProduct.specs).toHaveLength(2)
    expect(store.error.productDetail).toBe('')
  })

  it('requests the selected category and page directly even beyond 50 services', async () => {
    publicApi.getServices.mockResolvedValue({
      list: [{ id: 's-083', title: '照看', category: 'boarding' }],
      pagination: { page: 4, pageSize: 20, total: 61, totalPages: 4 }
    })
    const store = useCatalogStore()
    const filters = { petType: 'dog', page: 4, pageSize: 20, category: 'boarding', maxMinutes: 90 }
    await store.fetchServiceList(filters)
    expect(publicApi.getServices).toHaveBeenCalledWith(filters)
    expect(store.serviceList[0]).toMatchObject({ id: 's-083', category: 'boarding' })
    expect(store.servicePagination.total).toBe(61)
  })

  it('loads service detail with stores, live slots, and a bookable current service', async () => {
    publicApi.getServiceDetail.mockResolvedValue({
      item: {
        id: 's-001',
        title: '基础洗护 · 标准套餐',
        subtitle: '门店 60 分钟基础洁净护理',
        pet_type: 'all',
        price: 128,
        member_price: 108,
        original_price: 158,
        duration_minutes: 60,
        badge: '热门',
        highlights: ['基础洗护', '耳道护理'],
        summary: ['短毛猫'],
        notice: ['请提前 10 分钟到店'],
        cover_url: 'https://example.com/service.jpg',
        rating: 4.8,
        review_count: 612,
        service_images: [{ image_url: 'https://example.com/service-1.jpg' }]
      }
    })
    publicApi.getStores.mockResolvedValue({
      list: [
        {
          id: 'store-1',
          name: 'PetLife 生活馆 · 静安寺店',
          phone: '13527882788',
          address: '静安区南京西路 188 号',
          business_hours: '10:00-22:00',
          cover_url: 'https://example.com/store.jpg',
          status: 'active'
        }
      ]
    })
    publicApi.getStoreSlots.mockResolvedValue({
      list: [
        { id: 't-1', label: '10:00', capacity: 3, used: 0, remaining: 3, isAvailable: true },
        { id: 't-2', label: '11:30', capacity: 1, used: 1, remaining: 0, isAvailable: false }
      ]
    })

    const store = useCatalogStore()
    await store.fetchServiceDetail('s-001')

    expect(publicApi.getStoreSlots).toHaveBeenCalledWith(
      'store-1',
      expect.objectContaining({
        serviceId: 's-001'
      })
    )
    expect(store.currentService).toMatchObject({
      id: 's-001',
      includes: ['基础洗护', '耳道护理'],
      storeOptions: [
        {
          id: 'store-1',
          name: 'PetLife 生活馆 · 静安寺店'
        }
      ]
    })
    expect(store.serviceSlots).toEqual([
      { id: 't-1', label: '10:00', capacity: 3, used: 0, remaining: 3, available: true },
      { id: 't-2', label: '11:30', capacity: 1, used: 1, remaining: 0, available: false }
    ])
    expect(store.selectedStoreId).toBe('store-1')
    expect(store.selectedSlotDate).toBeTruthy()
  })
})

describe('catalog request ordering', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.values(publicApi).forEach((mock) => mock.mockReset())
  })

  it('keeps the last pet filter when an older product response arrives late', async () => {
    const store = useCatalogStore()
    store.categories = [{ id: 'food' }]
    let finish
    publicApi.getProducts.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce({ list: [{ id: 'dog-food' }] })
    const old = store.fetchProductList({ petType: 'cat', keyword: '猫粮', sort: 'priceAsc' })
    await vi.waitFor(() => expect(publicApi.getProducts).toHaveBeenCalledOnce())
    await store.fetchProductList({ petType: 'dog' })
    finish({ list: [{ id: 'cat-food' }] })
    await old
    expect(store.productList[0].id).toBe('dog-food')
    expect(store.productFilters.keyword).toBe('')
    expect(store.productFilters.sort).toBeUndefined()
    expect(store.loading.products).toBe(false)
  })

  it('keeps the chosen day when a slower request for another store fails', async () => {
    const store = useCatalogStore()
    store.currentService = { id: 'service' }
    store.selectedSlotDate = '2026-06-10'
    let reject
    publicApi.getStoreSlots.mockReturnValueOnce(new Promise((_, fail) => { reject = fail }))
      .mockResolvedValueOnce({ list: [{ id: 'new-slot', isAvailable: true }] })
    const first = store.selectServiceStore('new-store')
    await store.selectServiceDate('2026-06-11')
    reject(new Error('older request'))
    await first
    expect(publicApi.getStoreSlots).toHaveBeenLastCalledWith('new-store', { date: '2026-06-11', serviceId: 'service', week: 1 })
    expect(store.serviceSlots[0].id).toBe('new-slot')
    expect(store.error.slots).toBe('')
  })

  it('replaces the previous store week and reconciles the device date with the server clock', async () => {
    const store = useCatalogStore()
    store.currentService = { id: 'service' }
    store.serviceDates = [{ date: '2026-12-31', remaining: 25 }]
    store.selectedStoreId = 'before'
    store.selectedSlotDate = '2026-12-31'
    publicApi.getStoreSlots.mockResolvedValue({
      list: [{ id: 't-2', isAvailable: true }],
      week: [{ date: '2027-01-01', remaining: 1, earliest: { id: 't-2', start: '14:30' } }]
    })
    const pending = store.selectServiceStore('after')
    expect(store.serviceDates[0].remaining).toBeUndefined()
    await pending
    expect(publicApi.getStoreSlots).toHaveBeenCalledTimes(2)
    expect(publicApi.getStoreSlots).toHaveBeenLastCalledWith('after', {
      date: '2027-01-01', serviceId: 'service', week: 1
    })
    expect(store.selectedSlotDate).toBe('2027-01-01')
    expect(store.serviceDates[0]).toMatchObject({ label: '今天', weekday: '周五', remaining: 1 })
  })

  it('retains product details when recommendations are offline', async () => {
    const store = useCatalogStore()
    publicApi.getProductDetail.mockResolvedValue({ item: { id: 'one' } })
    publicApi.getProducts.mockRejectedValue(new Error('offline'))
    await store.fetchProductDetail('one')
    expect(store.currentProduct.id).toBe('one')
    expect(store.error.productDetail).toBe('')
    expect(store.relatedProducts).toEqual([])
  })
})
