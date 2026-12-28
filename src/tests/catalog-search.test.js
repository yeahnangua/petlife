import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const getProducts = vi.hoisted(() => vi.fn())

vi.mock('@/api/public', () => ({ getProducts }))

import CatalogSearch from '@/components/CatalogSearch.vue'

async function mountSearch() {
  setActivePinia(createPinia())
  const router = createRouter({
    history: createWebHashHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/product/:id', name: 'product-detail', component: { template: '<div />' } }
    ]
  })
  await router.push('/')
  await router.isReady()
  const wrapper = mount(CatalogSearch, {
    props: { expanded: true },
    global: { plugins: [router] }
  })
  return { wrapper, router }
}

describe('CatalogSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    getProducts.mockReset()
    localStorage.clear()
    getProducts.mockResolvedValue({
      list: [{
        id: 'p-001',
        title: '鲜肉全价猫粮',
        subtitle: '低敏冷鲜配方',
        pet_type: 'cat',
        price: 268,
        member_price: 248,
        original_price: 298,
        stock_status: 'inStock',
        cover_url: '/images/products/cat-food.svg'
      }]
    })
  })

  it('debounces product suggestions and exposes a keyboard-selected option', async () => {
    const { wrapper } = await mountSearch()
    const input = wrapper.get('input')

    await input.setValue('猫粮')
    await input.trigger('input')
    await vi.advanceTimersByTimeAsync(180)
    await flushPromises()

    expect(getProducts).toHaveBeenCalledWith(
      expect.objectContaining({ keyword: '猫粮', suggest: '1', page: 1, pageSize: 5 }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(wrapper.text()).toContain('鲜肉全价猫粮')

    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.get('[role="option"]').attributes('aria-selected')).toBe('true')
  })

  it('remembers a submitted term and routes product suggestions to detail', async () => {
    const { wrapper, router } = await mountSearch()
    const input = wrapper.get('input')

    await input.setValue('猫粮')
    await input.trigger('input')
    await vi.advanceTimersByTimeAsync(180)
    await flushPromises()
    await wrapper.get('[role="option"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('product-detail')
    expect(router.currentRoute.value.params.id).toBe('p-001')
    expect(JSON.parse(localStorage.getItem('petlife:queries:guest'))).toEqual(['猫粮'])
  })
})
