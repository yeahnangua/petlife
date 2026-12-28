import { request } from '@/api/http'

function withQuery(path, query = {}) {
  const searchParams = new URLSearchParams()

  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value))
    }
  })

  const queryString = searchParams.toString()
  return queryString ? `${path}?${queryString}` : path
}

export function getDashboard(days = 7, end) {
  return request(withQuery('/api/admin/dashboard', { days: days === 7 ? undefined : days, end }))
}

export function listOrders(query = {}) {
  return request(withQuery('/api/admin/orders', query))
}

export function getOrderDetail(id) {
  return request(`/api/admin/orders/${id}`)
}

export function updateOrderStatus(id, status, details) {
  return request(`/api/admin/orders/${id}/status`, {
    method: 'POST',
    body: { ...details, status }
  })
}

export function listBookings(query = {}) {
  return request(withQuery('/api/admin/bookings', query))
}

export function getBookingDetail(id) {
  return request(`/api/admin/bookings/${id}`)
}

export function updateBookingStatus(id, status, confirmation) {
  return request(`/api/admin/bookings/${id}/status`, {
    method: 'POST',
    body: { status, confirmation }
  })
}

export function getReviews(status, page) {
  return request(withQuery('/api/admin/reviews', { status, page }))
}

export function decideReview(id, body) {
  return request('/api/admin/reviews/' + encodeURIComponent(id), { method: 'PUT', body })
}

export function getSchedule(params) {
  return request(withQuery('/api/admin/schedule', params))
}

export function updateSchedule(body) {
  return request('/api/admin/schedule', { method: 'PUT', body })
}

export function updateWeekLimits(body) {
  return request('/api/admin/schedule/week', { method: 'PUT', body })
}
