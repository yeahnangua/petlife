import { fetchJson } from '../../../src/shared/network/transport'
import { getSessionMarker, handleUnauthorized } from '@/api/auth'

function buildHeaders(marker, body, headers = {}) {
  const nextHeaders = new Headers(headers)

  if (marker) {
    nextHeaders.set('x-petlife-session', marker)
  }

  if (!(body instanceof FormData) && !nextHeaders.has('Content-Type')) {
    nextHeaders.set('Content-Type', 'application/json')
  }

  if (!nextHeaders.has('Accept')) {
    nextHeaders.set('Accept', 'application/json')
  }

  return nextHeaders
}

export async function request(path, options = {}) {
  const { body, headers, timeoutMs, ...rest } = options
  const marker = getSessionMarker()
  const { response, payload } = await fetchJson(path, {
    ...rest,
    credentials: 'same-origin',
    redirect: 'error',
    headers: buildHeaders(marker, body, headers),
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined
  }, '暂时无法连接后台，请确认服务已启动后重试', timeoutMs)
  if (marker !== getSessionMarker()) throw new Error('登录状态已变化，请刷新后再试')
  if (response.status === 401) {
    handleUnauthorized()
    throw new Error(payload?.message || '登录状态已失效，请重新登录')
  }

  if (!response.ok || payload?.code !== 0) {
    const fallback = response.ok
      ? '后台返回了无法识别的数据，请稍后重试'
      : `请求失败（${response.status}），请稍后重试`
    const error = new Error(payload?.message || fallback)
    error.data = payload?.data ?? null
    error.code = payload?.code
    error.status = response.status
    throw error
  }

  return payload.data ?? {}
}
