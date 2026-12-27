import { fetchJson } from '../../../src/shared/network/transport'

export const SESSION_STORAGE = 'petlife.admin.session'
const endpoint = '/api/admin/session'
let unauthorizedHandler = null

// The marker alone cannot authorize a request. Only the API sets and reads
// the paired HttpOnly cookie. Remove the legacy key without replaying it.
export function getSessionMarker() {
  if (typeof window === 'undefined') return ''
  window.localStorage.removeItem('petlife.admin.key')
  return window.localStorage.getItem(SESSION_STORAGE) ?? ''
}

export function clearSession() {
  if (typeof window !== 'undefined') window.localStorage.removeItem(SESSION_STORAGE)
}

export async function createSession(key) {
  const { response, payload } = await fetchJson(endpoint, {
    method: 'POST', headers: { 'x-admin-key': key }, credentials: 'same-origin', redirect: 'error'
  }, '暂时无法连接后台，请稍后再试', 15000)
  if (response.status === 401) throw new Error('管理员密钥无效，请重新输入。')
  if (response.status === 429 && Number.isSafeInteger(payload?.data?.retry_after)) {
    throw new Error(`登录尝试过于频繁，请在 ${payload.data.retry_after} 秒后重试。`)
  }
  const marker = payload?.data?.marker
  if (!response.ok || payload?.code !== 0 || !marker || typeof marker !== 'string') {
    throw new Error('登录失败，请检查后台服务后重试。')
  }
  window.localStorage.setItem(SESSION_STORAGE, marker)
  return marker
}

export async function revokeSession(marker) {
  const { response } = await fetchJson(endpoint, {
    method: 'DELETE', headers: { 'x-petlife-session': marker }, credentials: 'same-origin', keepalive: true
  }, '暂时无法连接后台', 8000)
  return response.ok || response.status === 401
}

export function registerUnauthorizedHandler(handler) {
  unauthorizedHandler = handler
}

export function handleUnauthorized() {
  clearSession()
  unauthorizedHandler?.()
}
