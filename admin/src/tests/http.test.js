import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearAdminKey, getAdminKey, setAdminKey } from '@/api/auth'
import { request } from '@/api/http'

describe('admin http client', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    clearAdminKey()
  })

  it('handles an empty 401 even if the server did not send JSON', async () => {
    setAdminKey('expired')
    vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }))
    await expect(request('/api/admin/products')).rejects.toThrow('登录状态已失效')
    expect(getAdminKey()).toBe('')
  })

  it('does not sign out a newer session when an old request fails', async () => {
    setAdminKey('old')
    vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }))
    const pending = request('/api/admin/products')
    setAdminKey('new')
    await expect(pending).rejects.toThrow('登录状态已变化')
    expect(getAdminKey()).toBe('new')
  })

  it('turns an unavailable backend into a helpful retry message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(request('/api/admin/dashboard')).rejects.toThrow('暂时无法连接后台')
  })

  it('handles empty non-json responses without leaking JSON parse errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })))

    await expect(request('/api/admin/dashboard')).rejects.toThrow('请求失败')
  })

  it('reports malformed successful responses clearly', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>oops</html>', { status: 200 })))

    await expect(request('/api/admin/dashboard')).rejects.toThrow('无法识别的数据')
  })
})
