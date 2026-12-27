import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App.vue'
import { createAdminRouter } from '@/router'
import { SESSION_STORAGE } from '@/api/auth'

function createApiResponse(data, status = 200, message = 'ok') {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({
      code: status >= 200 && status < 300 ? 0 : 40100,
      message,
      data
    })
  }
}

async function mountAdminApp(path = '/', adminKey = '') {
  localStorage.clear()

  if (adminKey) {
    localStorage.setItem(SESSION_STORAGE, adminKey)
  }

  const pinia = createPinia()
  setActivePinia(pinia)

  const router = createAdminRouter(pinia)
  router.push(path)
  await router.isReady()

  const wrapper = mount(App, {
    global: {
      plugins: [pinia, router]
    }
  })

  await flushPromises()

  return {
    router,
    wrapper
  }
}

describe('admin session auth', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(createApiResponse({ counts: {}, activity: [] })))
  })

  it('redirects unauthenticated visitors to the login page', async () => {
    const { router, wrapper } = await mountAdminApp('/')

    expect(router.currentRoute.value.fullPath).toBe('/login')
    expect(wrapper.text()).toContain('管理员登录')
  })

  it('restores a filtered queue after login', async () => {
    const path = '/orders?status=pendingShipment'
    const { router, wrapper } = await mountAdminApp(path)
    expect(router.currentRoute.value.query.redirect).toBe(path)
    global.fetch.mockResolvedValueOnce(createApiResponse({ marker: 'session-only' }))
    await wrapper.get('input[type=password]').setValue('demo-admin-key')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(global.fetch.mock.calls[0][0]).toBe('/api/admin/session')
    expect(localStorage.getItem(SESSION_STORAGE)).toBe('session-only')
    expect(localStorage.getItem('petlife.admin.key')).toBeNull()
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe(path))
    expect(wrapper.get('[aria-label="订单状态"]').element.value).toBe('pendingShipment')
  })

  it('restores a signed-in deep link on reload and avoids recursive redirects', async () => {
    const path = '/orders?status=pendingShipment'
    const { router } = await mountAdminApp('/login?redirect=' + encodeURIComponent(path), 'active')
    expect(router.currentRoute.value.fullPath).toBe(path)
    await router.push('/login?redirect=/login')
    expect(router.currentRoute.value.fullPath).toBe('/')
  })

  it('keeps a failed login out of the shell and clears the password field', async () => {
    const { router, wrapper } = await mountAdminApp('/')
    global.fetch.mockResolvedValueOnce(createApiResponse(null, 401))
    await wrapper.get('input[type=password]').setValue('rejected')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/login')
    expect(wrapper.get('[role=alert]').text()).toContain('密钥无效')
    expect(wrapper.get('input[type=password]').element.value).toBe('')
    expect(localStorage.length).toBe(0)
  })

  it('shows the next login opportunity when the server is busy', async () => {
    const { wrapper } = await mountAdminApp('/')
    global.fetch.mockResolvedValueOnce(createApiResponse({ retry_after: 23 }, 429))
    await wrapper.get('input[type=password]').setValue('demo')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toContain('23 秒后重试')
    expect(localStorage.length).toBe(0)
  })

  it('opens the dashboard with a session marker', async () => {
    const { router, wrapper } = await mountAdminApp('/', 'demo-admin-key')

    expect(router.currentRoute.value.fullPath).toBe('/')
    expect(wrapper.text()).toContain('PetLife')
    expect(wrapper.text()).toContain('Admin')
    expect(wrapper.text()).toContain('后台概览')
  })

  it('clears the session marker and returns to the login page after logout', async () => {
    const { router, wrapper } = await mountAdminApp('/', 'demo-admin-key')

    await wrapper.get('[data-test=\"logout\"]').trigger('click')
    await flushPromises()

    expect(localStorage.getItem(SESSION_STORAGE)).toBeNull()
    expect(router.currentRoute.value.fullPath).toBe('/login')
  })

  it('loads the dashboard summary and sends the paired header without the long-lived key', async () => {
    global.fetch.mockResolvedValueOnce(createApiResponse({
      counts: { categories: 2, products: 3, services: 2, stores: 1, orders: 2, bookings: 1, soldOut: 1 },
      activity: [{ day: '2026-12-24', orders: 1, bookings: 0 }]
    }))

    const { wrapper } = await mountAdminApp('/', 'demo-admin-key')

    expect(wrapper.text()).toContain('概览')
    expect(wrapper.text()).toContain('分类')
    expect(wrapper.text()).toContain('商品')
    expect(wrapper.text()).toContain('服务')
    expect(wrapper.text()).toContain('门店')
    expect(wrapper.text()).toContain('时段')
    expect(wrapper.text()).toContain('订单')
    expect(wrapper.text()).toContain('预约')
    expect(wrapper.get('[data-test="stat-categories"]').text()).toContain('2')
    expect(wrapper.get('[data-test="stat-products"]').text()).toContain('3')
    expect(wrapper.get('[data-test="stat-services"]').text()).toContain('2')
    expect(wrapper.get('[data-test="stat-stores"]').text()).toContain('1')
    expect(wrapper.get('[data-test="stat-orders"]').text()).toContain('2')
    expect(wrapper.get('[data-test="stat-bookings"]').text()).toContain('1')
    expect(global.fetch).toHaveBeenCalledOnce()
    expect(global.fetch.mock.calls[0][0]).toBe('/api/admin/dashboard')
    expect(global.fetch.mock.calls[0][1].headers.has('x-admin-key')).toBe(false)
    expect(global.fetch.mock.calls[0][1].headers.get('x-petlife-session')).toBe('demo-admin-key')
    expect(wrapper.get('[data-test="stat-orders"]').attributes('href')).toContain('/orders?status=pendingShipment')
    expect(wrapper.get('[data-test="stat-bookings"]').attributes('href')).toContain('/bookings?status=pendingService')
    expect(wrapper.get('[data-test="stat-soldOut"]').attributes('href')).toContain('/products?stock=soldOut')
  })

  it('clears session and returns to login when an admin request gets 401', async () => {
    global.fetch.mockResolvedValue(createApiResponse(null, 401, 'unauthorized'))

    const { router } = await mountAdminApp('/', 'demo-admin-key')

    expect(localStorage.getItem(SESSION_STORAGE)).toBeNull()
    expect(router.currentRoute.value.fullPath).toBe('/login')
  })
})
