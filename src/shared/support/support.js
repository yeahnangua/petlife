// Both builds resolve @/api/http to their own session-aware request client.
import { request } from '@/api/http'

export const states = { all: '全部', waiting: '待商家回复', answered: '商家已回复', closed: '已解决' }

export function inboxFilters(staff, query) {
  const status = Object.hasOwn(states, query.status) && typeof query.status === 'string'
    ? query.status : staff ? 'waiting' : 'all'
  const page = typeof query.page === 'string' && /^[1-9]\d{0,7}$/.test(query.page) ? Number(query.page) : 1
  const q = typeof query.q === 'string' ? query.q.slice(0, 80).trim() : ''
  return { status, page, q }
}

export function inboxLink({ status, page, q }) {
  return { path: '/support', query: { status, page: page > 1 ? page : undefined, q: q || undefined } }
}

export function supportRequest(staff, suffix, body) {
  const base = staff ? '/api/admin/support' : '/api/user/support'
  return request(base + suffix, body ? { method: 'POST', body } : {})
}
