import { fetchJson } from '../shared/network/transport'
import { getMobileToken, handleUnauthorized } from './mobileSession'

function isPlainObject(value) {
  return Object.prototype.toString.call(value) === '[object Object]'
}

export function withQuery(path, params = {}) {
  const searchParams = new URLSearchParams()

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return
    }

    searchParams.append(key, String(value))
  })

  const query = searchParams.toString()
  return query ? `${path}?${query}` : path
}

export async function request(path, options = {}) {
  const {
    base = '',
    method = 'GET',
    headers = {},
    body,
    timeoutMs,
    ...rest
  } = options

  const init = {
    method,
    headers: {
      Accept: 'application/json',
      ...headers
    },
    ...rest
  }
  const token = getMobileToken()

  if (token && !init.headers.Authorization) {
    init.headers.Authorization = `Bearer ${token}`
  }

  if (body !== undefined) {
    if (body instanceof FormData || typeof body === 'string') {
      init.body = body
    } else if (isPlainObject(body) || Array.isArray(body)) {
      init.body = JSON.stringify(body)
      init.headers['Content-Type'] = init.headers['Content-Type'] || 'application/json'
    } else {
      init.body = body
    }
  }

  const { response, payload } = await fetchJson(
    `${base}${path}`, init, '暂时无法连接服务，请检查网络后重试', timeoutMs
  )
  if (token !== getMobileToken()) throw new Error('登录状态已变化，请刷新后再试')
  if (response.status === 401) handleUnauthorized()

  if (!response.ok || payload?.code !== 0) {
    const fallback = response.ok
      ? '服务返回了无法识别的数据，请稍后重试'
      : `请求失败（${response.status}），请稍后重试`
    const error = new Error(payload?.message || fallback)
    error.status = response.status
    error.code = payload?.code ?? response.status
    error.data = payload?.data ?? null
    throw error
  }

  return payload.data
}
