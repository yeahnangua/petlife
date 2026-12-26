import { defineStore } from 'pinia'
import {
  getBookingDetail, getOrderDetail, listBookings, listOrders,
  updateBookingStatus, updateOrderStatus
} from '@/api/operations'

const order = {
  key: 'order', list: 'orders', current: 'currentOrder', detail: 'orderDetail',
  fetchList: listOrders, fetchDetail: getOrderDetail, update: updateOrderStatus
}
const booking = {
  key: 'booking', list: 'bookings', current: 'currentBooking', detail: 'bookingDetail',
  fetchList: listBookings, fetchDetail: getBookingDetail, update: updateBookingStatus
}

// Both lists share the same selection rules. A new list invalidates pending detail requests.
async function fetchList(store, resource, status, params = {}) {
  const { list, current, detail } = resource
  const request = ++store.requests[list]
  store.pagination[list] = null
  const selectedId = store[current]?.id
  ++store.requests[detail]
  store.loading[detail] = false
  store.loading[list] = true
  store.filters[list] = status
  store.error = ''
  store[current] = null
  store[list] = []
  try {
    const data = await resource.fetchList({ ...params, ...(status ? { status } : {}) })
    if (request !== store.requests[list]) return
    store.pagination[list] = data.pagination || null
    store[list] = data.list || []
    const selected = store[list].find(item => item.id === selectedId) || store[list][0]
    if (selected) await fetchDetail(store, resource, selected.id)
    return store[list]
  } catch (error) {
    if (request !== store.requests[list]) return
    store.error = error.message || '列表加载失败'
    throw error
  } finally {
    if (request === store.requests[list]) store.loading[list] = false
  }
}

function applyRecord(store, resource, item) {
  const { list, current } = resource
  const matches = !store.filters[list] || item.status === store.filters[list]
  store[list] = matches
    ? store[list].map(row => row.id === item.id ? item : row)
    : store[list].filter(row => row.id !== item.id)
  store[current] = matches ? item : null
}

async function fetchDetail(store, resource, id) {
  const { detail, current } = resource
  const request = ++store.requests[detail]
  store.loading[detail] = true
  store.error = ''
  store[current] = null
  try {
    const data = await resource.fetchDetail(id)
    if (request !== store.requests[detail]) return
    const item = data[resource.key]
    applyRecord(store, resource, item)
    return item
  } catch (error) {
    if (request !== store.requests[detail]) return
    store.error = error.message || '详情加载失败'
    throw error
  } finally {
    if (request === store.requests[detail]) store.loading[detail] = false
  }
}

async function changeStatus(store, resource, id, status, ...args) {
  if (store.submitting) return
  const request = store.requests[resource.detail]
  store.submitting = true
  store.error = ''
  try {
    const data = await resource.update(id, status, ...args)
    const item = data[resource.key]
    if (request === store.requests[resource.detail]) applyRecord(store, resource, item)
    return item
  } catch (error) {
    store.error = error.message || '状态更新失败'
    throw error
  } finally {
    store.submitting = false
  }
}

export const useOperationsStore = defineStore('admin-operations', {
  state: () => ({
    orders: [], bookings: [], currentOrder: null, currentBooking: null,
    pagination: { orders: null, bookings: null },
    filters: { orders: '', bookings: '' },
    requests: { orders: 0, bookings: 0, orderDetail: 0, bookingDetail: 0 },
    loading: { orders: false, bookings: false, orderDetail: false, bookingDetail: false },
    submitting: false, error: ''
  }),
  actions: {
    fetchOrders(status = '', params) { return fetchList(this, order, status, params) },
    fetchOrderDetail(id) { return fetchDetail(this, order, id) },
    changeOrderStatus(id, status, ...args) { return changeStatus(this, order, id, status, ...args) },
    fetchBookings(status = '', params) { return fetchList(this, booking, status, params) },
    fetchBookingDetail(id) { return fetchDetail(this, booking, id) },
    changeBookingStatus(id, status, ...args) { return changeStatus(this, booking, id, status, ...args) }
  }
})
