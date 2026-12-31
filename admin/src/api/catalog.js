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

export function listCategories() {
  return request('/api/admin/categories')
}

export function createCategory(payload) {
  return request('/api/admin/categories', {
    method: 'POST',
    body: payload
  })
}

export function updateCategory(id, payload) {
  return request(`/api/admin/categories/${id}`, {
    method: 'PUT',
    body: payload
  })
}

export function deleteCategory(id) {
  return request(`/api/admin/categories/${id}`, {
    method: 'DELETE'
  })
}

export function listProducts(query = {}, signal) {
  return request(withQuery('/api/admin/products', query), { signal })
}

export function createProduct(payload) {
  return request('/api/admin/products', {
    method: 'POST',
    body: payload
  })
}

export function updateProduct(id, payload) {
  return request(`/api/admin/products/${id}`, {
    method: 'PUT',
    body: payload
  })
}

export function deleteProduct(id, revision) {
  return request(withQuery(`/api/admin/products/${encodeURIComponent(id)}`, { revision }), {
    method: 'DELETE'
  })
}

export function generateProductAiDraft(payload) {
  return request('/api/admin/products/ai-draft', {
    method: 'POST',
    body: payload
  })
}

export function generateServiceAiDraft(payload) {
  return request('/api/admin/services/ai-draft', {
    method: 'POST',
    body: payload
  })
}

export function listServices(query = {}, signal) {
  return request(withQuery('/api/admin/services', query), { signal })
}

export function createService(payload) {
  return request('/api/admin/services', {
    method: 'POST',
    body: payload
  })
}

export function updateService(id, payload) {
  return request(`/api/admin/services/${id}`, {
    method: 'PUT',
    body: payload
  })
}

export function deleteService(id, revision, review) {
  return request(withQuery(`/api/admin/services/${encodeURIComponent(id)}`, { revision, waitlist_review: review }), {
    method: 'DELETE'
  })
}

export function listStores(query = {}) {
  return request(withQuery('/api/admin/stores', query))
}

export function createStore(payload) {
  return request('/api/admin/stores', {
    method: 'POST',
    body: payload
  })
}

export function updateStore(id, payload) {
  return request(`/api/admin/stores/${id}`, {
    method: 'PUT',
    body: payload
  })
}

export function deleteStore(id, revision, review) {
  return request(withQuery(`/api/admin/stores/${encodeURIComponent(id)}`, { revision, waitlist_review: review }), {
    method: 'DELETE'
  })
}

export function listTimeSlots(query = {}) {
  return request(withQuery('/api/admin/time-slots', query))
}

export function createTimeSlot(payload) {
  return request('/api/admin/time-slots', {
    method: 'POST',
    body: payload
  })
}

export function updateTimeSlot(id, payload) {
  return request(`/api/admin/time-slots/${id}`, {
    method: 'PUT',
    body: payload
  })
}

export function deleteTimeSlot(id, revision, review) {
  return request(withQuery(`/api/admin/time-slots/${encodeURIComponent(id)}`, { revision, waitlist_review: review }), {
    method: 'DELETE'
  })
}

export function getInventory(id, before) {
  return request(withQuery(`/api/admin/products/${encodeURIComponent(id)}/inventory`, { before }))
}

export function adjustInventory(id, body) {
  return request(`/api/admin/products/${encodeURIComponent(id)}/inventory`, { method: 'POST', body })
}

export function getStockPlan(query, signal) {
  return request(withQuery('/api/admin/stock-plan', query), { signal })
}

export function receiveStock(items, note) {
  return request('/api/admin/stock-plan/receive', { method: 'POST', body: { items, note } })
}

export const listMarkdowns = (query, signal) => request(withQuery('/api/admin/markdowns', query), { signal })
export const previewMarkdowns = items => request('/api/admin/markdowns/preview', { method: 'POST', body: { items } })
export const publishMarkdowns = items => request('/api/admin/markdowns', { method: 'POST', body: { items } })
