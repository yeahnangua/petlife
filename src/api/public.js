import { request, withQuery } from './http'

export function getCategories() {
  return request('/api/public/categories')
}

export function getProducts(params = {}, options = {}) {
  return request(withQuery('/api/public/products', params), options)
}

export function getProductDetail(id, options = {}) {
  return request(`/api/public/products/${encodeURIComponent(id)}`, options)
}

export function getServices(params = {}) {
  return request(withQuery('/api/public/services', params))
}

export function getServiceDetail(id) {
  return request(`/api/public/services/${id}`)
}

export function getOpenings(signal) {
  return request('/api/public/openings', { cache: 'no-store', signal })
}

export function getStores() {
  return request('/api/public/stores')
}

export function getStoreSlots(storeId, params = {}) {
  return request(withQuery(`/api/public/stores/${storeId}/slots`, params))
}

export function sendAiConsultMessage(payload) {
  return request('/api/public/ai-consult', {
    method: 'POST',
    body: payload
  })
}

export function getVisualCatalog({ after, sample, signal } = {}) {
  return request(withQuery('/api/public/visual-search/catalog', { after, sample: sample ? 1 : undefined }), { signal })
}

export function recognizeVisualSearchImage(payload, { signal } = {}) {
  return request('/api/public/visual-search/recognize', {
    signal,
    method: 'POST',
    body: payload
  })
}

export function scoreVisualSearchProducts(payload, { signal } = {}) {
  return request('/api/public/visual-search/similarity', {
    signal,
    method: 'POST',
    body: payload
  })
}

export function getReviews(kind, id, page) {
  return request(withQuery(`/api/public/reviews/${kind}/${encodeURIComponent(id)}`, { page }))
}

export function getVisualSearchOptions() {
  return request('/api/public/visual-search/options')
}

export const getPriceHistory = id => request('/api/public/products/' + encodeURIComponent(id) + '/prices')
