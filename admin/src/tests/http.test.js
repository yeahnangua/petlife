import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearSession, getSessionMarker, SESSION_STORAGE } from '@/api/auth'
import { request } from '@/api/http'

describe('admin http client', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    clearSession()
  })

  it('discards the legacy key rather than sending it as a session', () => {
    localStorage.setItem('petlife.admin.key', 'old')
    expect(getSessionMarker()).toBe('')
    expect(localStorage.getItem('petlife.admin.key')).toBeNull()
  })

  it('handles an empty 401 even if the server did not send JSON', async () => {
    localStorage.setItem(SESSION_STORAGE, 'expired')
    vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }))
    await expect(request('/api/admin/products')).rejects.toThrow('登录状态已失效')
    expect(getSessionMarker()).toBe('')
  })

  it('does not sign out a newer session when an old request fails', async () => {
    localStorage.setItem(SESSION_STORAGE, 'old')
    vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }))
    const pending = request('/api/admin/products')
    localStorage.setItem(SESSION_STORAGE, 'new')
    await expect(pending).rejects.toThrow('登录状态已变化')
    expect(getSessionMarker()).toBe('new')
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
