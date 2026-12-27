import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRouter, createWebHashHistory } from 'vue-router'

const userApi = vi.hoisted(() => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItem: vi.fn(),
  replaceCartChoice: vi.fn(),
  updateCartSelection: vi.fn(),
  deleteCartItem: vi.fn(),
  clearInvalidCartItems: vi.fn(),
  getAddresses: vi.fn(),
  createAddress: vi.fn(),
  updateAddress: vi.fn(),
  deleteAddress: vi.fn(),
  getCoupons: vi.fn(),
  createOrder: vi.fn(),
  getOrderDetail: vi.fn()
}))

vi.mock('@/api/user', () => userApi)
vi.mock('@/api/public', () => ({ getProductDetail: vi.fn(), getStores: vi.fn() }))

import { getProductDetail, getStores } from '@/api/public'

import { useCartStore } from '@/stores/cart'
import CartView from '@/views/CartView.vue'
import OrderConfirmView from '@/views/OrderConfirmView.vue'

function createTestRouter(routes) {
  const router = createRouter({
    history: createWebHashHistory(),
    routes
  })

  return router
}

function makeCartResponse(overrides = {}) {
  return {
    list: [
      {
        id: 'ci_001',
        productId: 'p-001',
        specKey: '3kg|鸡肉',
        specLabel: '3kg · 鸡肉',
        quantity: 1,
        selected: true,
        isValid: true,
        invalidReason: '',
        product: {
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
      },
      {
        id: 'ci_002',
        productId: 'p-008',
        specKey: '苔绿色',
        specLabel: '苔绿色',
        quantity: 1,
        selected: false,
        isValid: false,
        invalidReason: '商品已售罄',
        product: {
          id: 'p-008',
          category_id: 'all-travel',
          category_slug: 'travel',
          title: '轻量出行包',
          subtitle: '可折叠便携',
          pet_type: 'all',
          price: 168,
          member_price: 148,
          original_price: 188,
          stock_status: 'soldOut',
          badge: '',
          tags: ['出行'],
          specs: [{ group: '颜色', options: ['苔绿色'] }],
          summary: ['轻量便携'],
          suitable_text: '适合短途出行',
          cover_url: 'https://example.com/bag.jpg',
          rating: 4.7,
          review_count: 88,
          sold_count: 430
        }
      }
    ],
    summary: {
      selectedCount: 1,
      invalidCount: 1,
      totalAmount: 248
    },
    ...overrides
  }
}

function makeAddressResponse(overrides = {}) {
  return {
    list: [
      {
        id: 'addr_001',
        receiver_name: '拾柒',
        receiver_phone: '13527882788',
        region: '上海市 静安区 南京西路街道',
        detail_address: '梅园里小区 12 号 3B 室',
        tag: '家',
        is_default: true
      }
    ],
    ...overrides
  }
}

function confirmation(payable, discount = 0) {
  const { receiver_name, receiver_phone, region, detail_address } = makeAddressResponse().list[0]
  return { receiver_name, receiver_phone, region, detail_address, payable, discount, shipping: 12 }
}

describe('cart and order flow', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.values(userApi).forEach((mock) => mock.mockReset())
    getStores.mockResolvedValue({ list: [] })
    userApi.getCoupons.mockResolvedValue({ list: [] })
  })

  it('adds products through the real cart api and refreshes merged quantities', async () => {
    userApi.getCart
      .mockResolvedValueOnce(makeCartResponse({
        list: [makeCartResponse().list[0]],
        summary: { selectedCount: 1, invalidCount: 0, totalAmount: 248 }
      }))
      .mockResolvedValueOnce(makeCartResponse({
        list: [
          {
            ...makeCartResponse().list[0],
            quantity: 3
          }
        ],
        summary: { selectedCount: 3, invalidCount: 0, totalAmount: 744 }
      }))
    userApi.addCartItem.mockResolvedValue({
      item: { id: 'ci_001', quantity: 3 }
    })

    const store = useCartStore()
    await store.fetchCart()
    await store.addProduct(
      {
        id: 'p-001',
        memberPrice: 248,
        price: 268,
        stockStatus: 'inStock'
      },
      '3kg · 鸡肉',
      2
    )

    expect(userApi.addCartItem).toHaveBeenCalledWith({
      product_id: 'p-001',
      spec_key: '3kg|鸡肉',
      spec_label: '3kg · 鸡肉',
      quantity: 2
    })
    expect(store.items).toHaveLength(1)
    expect(store.items[0].quantity).toBe(3)
    expect(store.summary.selectedCount).toBe(3)
  })

  it('shows invalid cart items returned by the user cart api', async () => {
    userApi.getCart.mockResolvedValue(makeCartResponse())

    const router = createTestRouter([{ path: '/cart', component: CartView }])
    router.push('/cart')
    await router.isReady()

    const wrapper = mount(CartView, {
      global: {
        plugins: [router]
      }
    })

    await flushPromises()

    expect(wrapper.text()).toContain('失效商品')
    expect(wrapper.text()).toContain('商品已售罄')
  })

  it('blocks checkout on combined stock shortages and lets a reduced stock line recover', async () => {
    const row = makeCartResponse().list[0]
    row.product.stock = 2
    const second = { ...row, id: 'ci_003', specKey: '1.5kg|牛肉', specLabel: '1.5kg · 牛肉', quantity: 2 }
    userApi.getCart.mockResolvedValue(makeCartResponse({ list: [row, second] }))
    const router = createTestRouter([{ path: '/cart', component: CartView }, { path: '/product/:id', component: {} }])
    await router.push('/cart')
    const wrapper = mount(CartView, { global: { plugins: [router] } })
    await flushPromises()
    expect(wrapper.text()).toContain('各规格共选 3 件')
    expect(wrapper.get('.cart__checkout').element.disabled).toBe(true)
    const cart = useCartStore()
    cart.items[1].selected = false
    cart.items[0].quantity = 6
    await wrapper.vm.$nextTick()
    userApi.getCart.mockResolvedValue(makeCartResponse({ list: [{ ...row, quantity: 2 }] }))
    await wrapper.get('[aria-label="减少数量"]').trigger('click')
    await flushPromises()
    expect(userApi.updateCartItem).toHaveBeenCalledWith('ci_001', {
      quantity: 2, selected: true, expected: { id: 'ci_001', spec_key: '3kg|鸡肉', quantity: 6, selected: true }
    })
    expect(wrapper.get('.cart__checkout').element.disabled).toBe(false)
    wrapper.unmount()
  })

  it('selects only purchasable lines and blocks checkout until a stale basket is refreshed', async () => {
    const cart = useCartStore()
    const data = makeCartResponse()
    userApi.getCart.mockResolvedValue(data)
    userApi.updateCartSelection.mockRejectedValueOnce(new Error('购物车已变化，请刷新后重试'))
    const router = createTestRouter([{ path: '/cart', component: CartView }, { path: '/product/:id', component: {} }])
    await router.push('/cart')
    const wrapper = mount(CartView, { global: { plugins: [router] } })
    await flushPromises()
    await wrapper.get('.cart__bulk button').trigger('click')
    await flushPromises()
    expect(userApi.updateCartSelection).toHaveBeenCalledWith({
      selected: false, expected: [{ id: 'ci_001', spec_key: '3kg|鸡肉', quantity: 1, selected: true }]
    })
    expect(wrapper.get('[role="alert"]').text()).toContain('购物车已变化')
    expect(wrapper.get('.cart__checkout').element.disabled).toBe(true)
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.get('.cart__checkout').element.disabled).toBe(false)
    expect(cart.invalidItems).toHaveLength(1)
    wrapper.unmount()
  })

  it('ignores an older cart read after an edit or account reset', async () => {
    const cart = useCartStore()
    let resolve
    const delayed = () => new Promise(done => { resolve = done })
    userApi.getCart.mockImplementation(delayed)
    const read = cart.fetchCart()
    userApi.updateCartSelection.mockResolvedValueOnce(makeCartResponse({ list: [] }))
    await cart.selectAll(false)
    resolve(makeCartResponse())
    await read
    expect(cart.items).toEqual([])
    userApi.updateCartSelection.mockImplementationOnce(delayed)
    const edit = cart.selectAll(false)
    cart.$reset()
    resolve(makeCartResponse())
    await edit
    expect(cart.hydrated).toBe(false)
    expect(cart.items).toEqual([])
  })

  it('requires at least one address before creating an order', async () => {
    userApi.getCart.mockResolvedValue(makeCartResponse({
      list: [makeCartResponse().list[0]],
      summary: { selectedCount: 1, invalidCount: 0, totalAmount: 248 }
    }))
    userApi.getAddresses.mockResolvedValue({ list: [] })

    const router = createTestRouter([
      { path: '/order/confirm', component: OrderConfirmView },
      { path: '/orders/:id', component: { template: '<div>detail</div>' } }
    ])
    router.push('/order/confirm')
    await router.isReady()

    const wrapper = mount(OrderConfirmView, {
      global: {
        plugins: [router]
      }
    })

    await flushPromises()
    await wrapper.find('.button-primary').trigger('click')
    await flushPromises()

    expect(userApi.createOrder).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('下单前需要先添加收货地址')
  })

  it('supports store pickup even when the address service is unavailable and only offers participating stores', async () => {
    const store = { id: 'one', name: '南京店', address: '示例路', phone: '1234567', business_hours: '9-18', pickup_enabled: 1 }
    getStores.mockResolvedValue({ list: [store, { id: 'closed', name: '未开通', pickup_enabled: 0 }] })
    userApi.getCart.mockResolvedValue(makeCartResponse({ list: [makeCartResponse().list[0]] }))
    userApi.getAddresses.mockRejectedValue(new Error('地址请求失败'))
    userApi.createOrder.mockResolvedValue({ order: { id: 'order_pickup' } })
    const router = createTestRouter([
      { path: '/order/confirm', component: OrderConfirmView },
      { path: '/orders/:id', component: { template: '<div />' } }
    ])
    await router.push('/order/confirm')
    const wrapper = mount(OrderConfirmView, { global: { plugins: [router] } })
    await flushPromises()
    expect(wrapper.get('.oconfirm__submit').element.disabled).toBe(true)
    await wrapper.get('.fulfillment button:last-child').trigger('click')
    expect(wrapper.findAll('.branch')).toHaveLength(1)
    await wrapper.get('[autocomplete=name]').setValue('阿蓝')
    await wrapper.get('[type=tel]').setValue('1234567')
    await wrapper.get('.oconfirm__submit').trigger('click')
    await flushPromises()
    const payload = userApi.createOrder.mock.calls[0][0]
    expect(payload).not.toHaveProperty('address_id')
    expect(payload).toMatchObject({
      pickup: { store_id: store.id, name: '阿蓝', phone: '1234567' },
      confirmation: { store_name: store.name, address: store.address, shipping: 0, payable: 248 }
    })
    wrapper.unmount()
  })

  it('submits orders through the real api, refreshes cart, and routes to the detail page', async () => {
    userApi.getCart
      .mockResolvedValueOnce(makeCartResponse({
        list: [makeCartResponse().list[0]],
        summary: { selectedCount: 1, invalidCount: 0, totalAmount: 248 }
      }))
      .mockResolvedValueOnce({
        list: [],
        summary: { selectedCount: 0, invalidCount: 0, totalAmount: 0 }
      })
    userApi.getAddresses.mockResolvedValue(makeAddressResponse())
    userApi.createOrder.mockResolvedValue({
      order: {
        id: 'order_002',
        status: 'pendingShipment'
      }
    })

    const router = createTestRouter([
      { path: '/order/confirm', component: OrderConfirmView },
      { path: '/orders/:id', component: { template: '<div>detail</div>' } }
    ])
    router.push('/order/confirm')
    await router.isReady()

    const wrapper = mount(OrderConfirmView, {
      global: {
        plugins: [router]
      }
    })

    await flushPromises()
    await wrapper.find('.button-primary').trigger('click')
    await flushPromises()

    expect(userApi.createOrder).toHaveBeenCalledWith({
      confirmation: confirmation(260),
      request_id: expect.stringMatching(/^[a-f0-9]{32}$/),
      cart_items: [{ id: 'ci_001', quantity: 1, unit_price: 248 }],
      address_id: 'addr_001',
      remark: ''
    })
    expect(userApi.getCart).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.fullPath).toBe('/orders/order_002?backTo=/')
  })

  it('loads usable coupons on the confirm page and submits the selected coupon id', async () => {
    userApi.getCart
      .mockResolvedValueOnce(makeCartResponse({
        list: [makeCartResponse().list[0]],
        summary: { selectedCount: 1, invalidCount: 0, totalAmount: 248 }
      }))
      .mockResolvedValueOnce({
        list: [],
        summary: { selectedCount: 0, invalidCount: 0, totalAmount: 0 }
      })
    userApi.getAddresses.mockResolvedValue(makeAddressResponse())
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
          available: true,
          unavailable_reason: ''
        },
        {
          id: 'uc_high_threshold_001',
          campaign_id: 'coupon_cart_399_50',
          name: '大额护理券',
          description: '满 399 减 50',
          discount_amount: 50,
          min_order_amount: 399,
          target_type: 'universal',
          status: 'available',
          available: false,
          unavailable_reason: 'coupon threshold is not met'
        }
      ]
    })
    userApi.createOrder.mockResolvedValue({
      order: {
        id: 'order_002',
        status: 'pendingShipment'
      }
    })

    const router = createTestRouter([
      { path: '/order/confirm', component: OrderConfirmView },
      { path: '/orders/:id', component: { template: '<div>detail</div>' } }
    ])
    router.push('/order/confirm')
    await router.isReady()

    const wrapper = mount(OrderConfirmView, {
      global: {
        plugins: [router]
      }
    })

    await flushPromises()
    expect(wrapper.text()).toContain('购物车唤醒券')
    expect(wrapper.text()).toContain('大额护理券')
    expect(wrapper.text()).toContain('订单金额未满足使用门槛')
    expect(wrapper.text()).not.toContain('coupon threshold is not met')
    expect(wrapper.text()).toContain('优惠抵扣')
    expect(wrapper.text()).toContain('¥225')

    await wrapper.find('.button-primary').trigger('click')
    await flushPromises()

    expect(userApi.getCoupons).toHaveBeenCalledWith({ subtotal: 248, target: 'product', offers: 1 })
    expect(userApi.createOrder).toHaveBeenCalledWith({
      confirmation: confirmation(225, 35),
      request_id: expect.stringMatching(/^[a-f0-9]{32}$/),
      cart_items: [{ id: 'ci_001', quantity: 1, unit_price: 248 }],
      address_id: 'addr_001',
      coupon_id: 'uc_demo_001',
      remark: ''
    })
  })

  it('submits a single item from the URL without changing the cart, even on a double click', async () => {
    const product = makeCartResponse().list[0].product
    getProductDetail.mockResolvedValue({ item: { ...product, stock: 3 } })
    userApi.getAddresses.mockResolvedValue(makeAddressResponse())
    userApi.createOrder.mockResolvedValue({ order: { id: 'order_003' } })
    const router = createTestRouter([
      { path: '/order/confirm', component: OrderConfirmView },
      { path: '/orders/:id', component: { template: '<div />' } }
    ])
    const checkout = 'f'.repeat(32)
    await router.push('/order/confirm?buy=p-001&quantity=2&option=3kg&checkout=' + checkout)
    const wrapper = mount(OrderConfirmView, { global: { plugins: [router] } })
    await flushPromises()
    expect(wrapper.text()).toContain('单独购买')
    expect(userApi.getCoupons).toHaveBeenCalledWith({ subtotal: 496, target: 'product', offers: 1 })
    const button = wrapper.get('.oconfirm__submit')
    await Promise.all([button.trigger('click'), button.trigger('click')])
    await flushPromises()
    expect(userApi.createOrder).toHaveBeenCalledOnce()
    expect(userApi.createOrder).toHaveBeenCalledWith({
      confirmation: confirmation(508),
      address_id: 'addr_001', request_id: checkout, remark: '',
      direct_item: { product_id: 'p-001', options: ['3kg'], quantity: 2, unit_price: 248 }
    })
    expect(userApi.getCart).not.toHaveBeenCalled()
    expect(userApi.addCartItem).not.toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe('/orders/order_003')
  })

  it('blocks invalid direct links instead of displaying any previously selected cart items', async () => {
    const router = createTestRouter([{ path: '/order/confirm', component: OrderConfirmView }])
    await router.push('/order/confirm?buy=&quantity=1')
    const wrapper = mount(OrderConfirmView, { global: { plugins: [router] } })
    await flushPromises()
    expect(wrapper.text()).toContain('购买信息不完整')
    expect(wrapper.find('.oconfirm__submit').exists()).toBe(false)
    expect(userApi.getCart).not.toHaveBeenCalled()
  })
})
