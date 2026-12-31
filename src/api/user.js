import { request, withQuery } from './http'

export function getProfile() {
  return request('/api/user/profile')
}

export function updateProfile(payload) {
  return request('/api/user/profile', {
    method: 'PUT',
    body: payload
  })
}

export function getAddresses() {
  return request('/api/user/addresses')
}

export function createAddress(payload) {
  return request('/api/user/addresses', {
    method: 'POST',
    body: payload
  })
}

export function updateAddress(id, payload) {
  return request(`/api/user/addresses/${id}`, {
    method: 'PUT',
    body: payload
  })
}

export function deleteAddress(id, revision) {
  return request(`/api/user/addresses/${id}`, {
    method: 'DELETE',
    body: revision === undefined ? undefined : { revision }
  })
}

export function getPets(archived = false) {
  return request(archived ? '/api/user/pets?archived=1' : '/api/user/pets')
}

export function setPreferredPet(pet_id, previous) {
  return request('/api/user/pets/preferred', { method: 'PUT', body: { pet_id, previous } })
}

export function getPetJournal(id, before) {
  return request(withQuery(`/api/user/pets/${encodeURIComponent(id)}/journal`, { before }))
}

export function recordPetWeight(id, body) {
  return request(`/api/user/pets/${encodeURIComponent(id)}/weight`, { method: 'PUT', body })
}

export function archivePet(id, archived, revision) {
  return request(`/api/user/pets/${encodeURIComponent(id)}/archive`, { method: 'PUT', body: { archived, revision } })
}

export function claimCoupon(id) {
  return request(`/api/user/coupons/${encodeURIComponent(id)}/claim`, { method: 'POST' })
}

export function getCoupons(params = {}) {
  return request(withQuery('/api/user/coupons', params))
}

export function createPet(payload) {
  return request('/api/user/pets', {
    method: 'POST',
    body: payload
  })
}

export function updatePet(id, payload) {
  return request(`/api/user/pets/${id}`, {
    method: 'PUT',
    body: payload
  })
}

export function deletePet(id, revision) {
  return request(`/api/user/pets/${id}`, {
    method: 'DELETE',
    body: revision === undefined ? undefined : { revision }
  })
}

export function getCart() {
  return request('/api/user/cart')
}

export function addCartItem(payload) {
  return request('/api/user/cart/items', {
    method: 'POST',
    body: payload
  })
}

export function updateCartItem(id, payload) {
  return request(`/api/user/cart/items/${id}`, {
    method: 'PUT',
    body: payload
  })
}

export function updateCartSelection(body) {
  return request('/api/user/cart/selection', { method: 'PUT', body })
}

export function replaceCartChoice(id, body) {
  return request(`/api/user/cart/items/${encodeURIComponent(id)}/choice`, { method: 'PUT', body })
}

export function deleteCartItem(id, expected) {
  return request(`/api/user/cart/items/${id}`, {
    method: 'DELETE', body: expected ? { expected } : undefined
  })
}

export function clearInvalidCartItems(expected) {
  return request('/api/user/cart/invalid-items', {
    method: 'DELETE', body: expected ? { expected } : undefined
  })
}

export function createOrder(payload) {
  return request('/api/user/orders', {
    method: 'POST',
    body: payload
  })
}

export function getOrders() {
  return request('/api/user/orders')
}

export function getOrderDetail(id) {
  return request(`/api/user/orders/${id}`)
}

export function confirmReceipt(id) {
  return request(`/api/user/orders/${id}/receipt`, { method: 'POST' })
}

export function cancelOrder(id, expectedStatus) {
  return request(`/api/user/orders/${id}/cancel`, {
    method: 'POST',
    ...(expectedStatus && { body: { expected_status: expectedStatus } })
  })
}

export function createBooking(payload) {
  return request('/api/user/bookings', {
    method: 'POST',
    body: payload
  })
}

export function getBookings() {
  return request('/api/user/bookings')
}

export function getBookingDetail(id) {
  return request(`/api/user/bookings/${id}`)
}

export function cancelBooking(id, confirmation) {
  return request(`/api/user/bookings/${encodeURIComponent(id)}/cancel`, {
    method: 'POST', body: { confirmation }
  })
}

export function rescheduleBooking(id, body) {
  return request(`/api/user/bookings/${encodeURIComponent(id)}/reschedule`, { method: 'POST', body })
}

export function getWaitlist(params) {
  return request(withQuery('/api/user/waitlist', params))
}

export function joinWaitlist(payload) {
  return request('/api/user/waitlist', { method: 'POST', body: payload })
}

export function leaveWaitlist(id, expectedStatus) {
  return request(`/api/user/waitlist/${encodeURIComponent(id)}/leave`, {
    method: 'POST', body: { expected_status: expectedStatus }
  })
}

export function saveReview(kind, source, body, remove = false) {
  return request(`/api/user/reviews/${kind}/${encodeURIComponent(source)}`, {
    method: remove ? 'DELETE' : 'PUT', body
  })
}
