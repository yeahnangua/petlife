import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { createMobileRouter, routes } from '@/router'
import { MOBILE_TOKEN_STORAGE, useAuthStore } from '@/stores/auth'
import { request } from '@/api/http'
import RecoveryView from '@/shared/network/RecoveryView.vue'

const fetchMock = vi.fn()
const mockOk = (data) => new Response(JSON.stringify({ code: 0, data }))
let pinia
function makeRouter() {
  return createMobileRouter(pinia, routes.map(r => ({
    ...r, component: r.name === 'reconnect' ? RecoveryView : { template: '<div />' }
  })))
}
beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  localStorage.clear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('scrollTo', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  localStorage.clear()
})

describe('account recovery', () => {
  it('retries a temporary outage without opening a private view or losing the requested filter', async () => {
    localStorage.setItem(MOBILE_TOKEN_STORAGE, 'local-session')
    const router = makeRouter()
    fetchMock.mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(mockOk({ user: { id: 'active' } }))
    const path = '/orders?status=pendingShipment'
    await router.push(path)
    expect(router.currentRoute.value.path).toBe('/reconnect')
    expect(useAuthStore().user).toBeNull()
    const screen = mount(RecoveryView, { global: { plugins: [pinia, router] } })
    await screen.get('button').trigger('click')
    await flushPromises()
    expect(screen.get('[role=alert]').text()).toContain('仍然无法连接')
    expect(useAuthStore().checked).toBe(false)
    expect(localStorage.getItem(MOBILE_TOKEN_STORAGE)).toBe('local-session')
    await screen.get('button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe(path)
    expect(useAuthStore().user.id).toBe('active')
    screen.unmount()
  })

  it('returns to login for an expired session and keeps the original destination', async () => {
    localStorage.setItem(MOBILE_TOKEN_STORAGE, 'expired')
    const router = makeRouter()
    fetchMock.mockResolvedValueOnce(new Response('', { status: 401 }))
    await router.push('/pets')
    expect(localStorage.getItem(MOBILE_TOKEN_STORAGE)).toBeNull()
    expect(router.currentRoute.value.fullPath).toBe('/login?redirect=/pets')
  })

  it('never includes a failed OAuth callback credential in the retry link', async () => {
    const router = makeRouter()
    fetchMock.mockRejectedValueOnce(new TypeError('network'))
    await router.push('/login?wechat_token=callback-session&redirect=/cart')
    expect(router.currentRoute.value.fullPath).toBe('/reconnect?redirect=/cart')
    expect(useAuthStore().user).toBeNull()
  })

  it('leaves a newer tab login alone when an earlier request finishes late', async () => {
    localStorage.setItem(MOBILE_TOKEN_STORAGE, 'first')
    let finish
    fetchMock.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const auth = useAuthStore()
    const first = auth.ensureSession()
    localStorage.setItem(MOBILE_TOKEN_STORAGE, 'second')
    finish(new Response('', { status: 401 }))
    expect(await first).toBe(false)
    expect(auth.user).toBeNull()
    expect(localStorage.getItem(MOBILE_TOKEN_STORAGE)).toBe('second')
  })
})

describe('bounded requests', () => {
  function untilAborted(signal) {
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => {
      reject(new DOMException('cancelled', 'AbortError'))
    }, { once: true }))
  }
  it('times out a stalled body without retrying a write', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementationOnce((_url, init) => Promise.resolve({ json: () => untilAborted(init.signal) }))
    const check = expect(request('/api/user/orders', { method: 'POST', timeoutMs: 70 })).rejects.toThrow('核对最新记录')
    await vi.advanceTimersByTimeAsync(80)
    await check
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('propagates caller cancellation and clears deadlines', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementationOnce((_url, init) => untilAborted(init.signal))
    const controller = new AbortController()
    const check = expect(request('/api/public/products', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort()
    await check
    expect(vi.getTimerCount()).toBe(0)
  })
})
