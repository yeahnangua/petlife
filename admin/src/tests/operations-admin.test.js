import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const operationsApi = vi.hoisted(() => ({
  listOrders: vi.fn(),
  getOrderDetail: vi.fn(),
  updateOrderStatus: vi.fn(),
  listBookings: vi.fn(),
  getBookingDetail: vi.fn(),
  updateBookingStatus: vi.fn()
}))

vi.mock('@/api/operations', () => operationsApi)

import { useOperationsStore } from '@/stores/operations'

function makeOrder(overrides = {}) {
  return {
    id: 'order_001',
    order_no: 'PL202612250001',
    status: 'pendingShipment',
    status_label: '待发货',
    item_count: 1,
    ...overrides
  }
}

function makeBooking(overrides = {}) {
  return {
    id: 'booking_001',
    booking_no: 'BK202612250001',
    status: 'pendingService',
    status_label: '待服务',
    ...overrides
  }
}

describe('admin operations store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.values(operationsApi).forEach((mock) => mock.mockReset())
  })

  it('loads the first order and keeps list/detail state in sync', async () => {
    const order = makeOrder()
    operationsApi.listOrders.mockResolvedValue({ list: [order] })
    operationsApi.getOrderDetail.mockResolvedValue({ order: { ...order, remark: '尽快发货' } })

    const store = useOperationsStore()
    await store.fetchOrders('pendingShipment')

    expect(operationsApi.listOrders).toHaveBeenCalledWith({ status: 'pendingShipment' })
    expect(operationsApi.getOrderDetail).toHaveBeenCalledWith(order.id)
    expect(store.currentOrder.remark).toBe('尽快发货')
    expect(store.orders).toHaveLength(1)
    expect(store.loading.orders).toBe(false)
    expect(store.loading.orderDetail).toBe(false)
  })

  it('updates an order status without duplicating the list item', async () => {
    const order = makeOrder()
    operationsApi.updateOrderStatus.mockResolvedValue({
      order: { ...order, status: 'completed', status_label: '已完成' }
    })

    const store = useOperationsStore()
    store.orders = [order]
    store.currentOrder = order
    await store.changeOrderStatus(order.id, 'completed')

    expect(operationsApi.updateOrderStatus).toHaveBeenCalledWith(order.id, 'completed')
    expect(store.orders).toHaveLength(1)
    expect(store.orders[0].status).toBe('completed')
    expect(store.currentOrder.status_label).toBe('已完成')
    expect(store.submitting).toBe(false)
  })

  it('loads and updates a booking through the same detail flow', async () => {
    const booking = makeBooking()
    operationsApi.listBookings.mockResolvedValue({ list: [booking] })
    operationsApi.getBookingDetail.mockResolvedValue({ booking: { ...booking, note: '带上疫苗本' } })
    operationsApi.updateBookingStatus.mockResolvedValue({
      booking: { ...booking, status: 'completed', status_label: '已完成' }
    })

    const store = useOperationsStore()
    await store.fetchBookings()
    expect(operationsApi.listBookings).toHaveBeenCalledWith({})
    expect(store.currentBooking.note).toBe('带上疫苗本')

    await store.changeBookingStatus(booking.id, 'completed')
    expect(operationsApi.updateBookingStatus).toHaveBeenCalledWith(booking.id, 'completed')
    expect(store.bookings).toHaveLength(1)
    expect(store.bookings[0].status).toBe('completed')
  })

  it('surfaces request errors and always clears loading flags', async () => {
    operationsApi.listOrders.mockRejectedValue(new Error('网络不可用'))
    const store = useOperationsStore()

    await expect(store.fetchOrders()).rejects.toThrow('网络不可用')
    expect(store.error).toBe('网络不可用')
    expect(store.loading.orders).toBe(false)
  })

  it('drops stale details when changing filters or selecting another item', async () => {
    const store = useOperationsStore()
    const slow = Promise.withResolvers()
    operationsApi.getOrderDetail.mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({ order: makeOrder({ id: 'new' }) })
    const previous = store.fetchOrderDetail('old')
    await store.fetchOrderDetail('new')
    slow.resolve({ order: makeOrder({ id: 'old' }) })
    await previous
    expect(store.currentOrder.id).toBe('new')
    operationsApi.listOrders.mockResolvedValueOnce({ list: [] })
    await store.fetchOrders('cancelled')
    expect(store.currentOrder).toBeNull()
    expect(store.orders).toEqual([])
  })

  it('removes completed bookings from the pending queue without showing stale actions', async () => {
    const store = useOperationsStore()
    const booking = makeBooking()
    operationsApi.listBookings.mockResolvedValueOnce({ list: [booking] })
    operationsApi.getBookingDetail.mockResolvedValueOnce({ booking })
    operationsApi.updateBookingStatus.mockResolvedValueOnce({ booking: makeBooking({ status: 'completed' }) })
    await store.fetchBookings('pendingService')
    await store.changeBookingStatus(booking.id, 'completed')
    expect(store.bookings).toEqual([])
    expect(store.currentBooking).toBeNull()
  })
})
