import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recognizeVisualSearchImage } from '@/api/public'
import { useCatalogStore } from '@/stores/catalog'
import SearchView from '@/views/SearchView.vue'

vi.mock('@/api/public', async importOriginal => ({
  ...await importOriginal(),
  recognizeVisualSearchImage: vi.fn()
}))

vi.mock('@/lib/searchPhoto', () => ({
  prepareSearchPhoto: vi.fn().mockResolvedValue({
    preview: 'data:image/jpeg;base64,cHJldmlldw==',
    thumbnail: 'data:image/jpeg;base64,dGlueQ=='
  })
}))

const historyKey = 'petlifeVisualSearchHistory'
const cover = '/images/products/cat-food.webp'
const response = {
  labels: ['猫粮', '主粮包装'],
  missingImages: 0,
  matches: [{
    score: 87,
    reason: '包装上的口味与规格一致',
    product: { id: 'p-001', title: '鲜肉全价猫粮', cover_url: cover, member_price: 248 }
  }]
}
let wrapper

async function mountSearchView() {
  const pinia = createPinia()
  setActivePinia(pinia)
  useCatalogStore().fetchVisualSearchProducts = vi.fn().mockResolvedValue({ list: [{ cover }] })

  const router = createRouter({
    history: createWebHashHistory(),
    routes: [
      { path: '/search', name: 'search', component: SearchView },
      { path: '/products', name: 'product-list', component: { template: '<div />' } },
      { path: '/product/:id', name: 'product-detail', component: { template: '<div />' } }
    ]
  })

  router.push('/search')
  await router.isReady()

  wrapper = mount(SearchView, {
    attachTo: document.body,
    global: {
      plugins: [router, pinia]
    }
  })
}

async function selectPhoto() {
  const input = wrapper.get('.search__file')
  const file = new File(['photo'], 'photo.png', { type: 'image/png' })
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
  await input.trigger('change')
  await flushPromises()
}

async function confirm() {
  await wrapper.get('.search__preview-actions .button-primary').trigger('click')
  await flushPromises()
}

describe('SearchView visual search flow', () => {
  beforeEach(() => {
    recognizeVisualSearchImage.mockReset().mockResolvedValue(response)
  })

  afterEach(() => {
    wrapper.unmount()
    localStorage.removeItem(historyKey)
  })

  it('renders the visual search entry and action sheet choices', async () => {
    await mountSearchView()

    expect(wrapper.text()).toContain('拍照搜商品')
    expect(wrapper.find('[aria-label="打开拍照搜商品"]').exists()).toBe(true)

    await wrapper.find('[aria-label="打开拍照搜商品"]').trigger('click')

    expect(document.body.textContent).toContain('拍照搜索')
    expect(document.body.textContent).toContain('从相册选择')
    expect(document.body.textContent).toContain('查看图搜历史')
    expect(recognizeVisualSearchImage).not.toHaveBeenCalled()
  })

  it('previews locally, then sends one photo and displays the server ranking without downloading the catalog', async () => {
    await mountSearchView()
    await selectPhoto()
    expect(wrapper.text()).toContain('DeepSeek')
    expect(recognizeVisualSearchImage).not.toHaveBeenCalled()
    await confirm()
    expect(useCatalogStore().fetchVisualSearchProducts).not.toHaveBeenCalled()
    expect(recognizeVisualSearchImage).toHaveBeenCalledTimes(1)
    expect(recognizeVisualSearchImage).toHaveBeenCalledWith(
      { imageDataUrl: 'data:image/jpeg;base64,cHJldmlldw==' }, { signal: expect.any(AbortSignal) }
    )
    expect(wrapper.get('.search__tags').text()).toContain('主粮包装')
    const card = wrapper.get('.search__card')
    expect(card.text()).toContain('鲜肉全价猫粮')
    expect(card.text()).toContain('87% 匹配')
    expect(card.text()).toContain('包装上的口味与规格一致')
    expect(card.attributes('href')).toContain('/product/p-001')
    expect(JSON.parse(localStorage.getItem(historyKey))).toEqual([expect.objectContaining({
      thumbUrl: 'data:image/jpeg;base64,dGlueQ==', topProductId: 'p-001', topProductTitle: '鲜肉全价猫粮'
    })])
  })

  it('uses a server-side sample and allows opting out of local history', async () => {
    await mountSearchView()
    await wrapper.get('.search__actions .search__ghost').trigger('click')
    await flushPromises()
    expect(useCatalogStore().fetchVisualSearchProducts).toHaveBeenCalledWith({ sample: true, signal: expect.any(AbortSignal) })
    expect(recognizeVisualSearchImage).not.toHaveBeenCalled()
    await wrapper.get('.search__choice input').setValue(false)
    await confirm()
    expect(recognizeVisualSearchImage.mock.calls[0][0]).toEqual({ sampleCover: cover })
    expect(localStorage.getItem(historyKey)).toBeNull()
    await wrapper.get('[type=search]').setValue(' 冻干 ')
    await wrapper.get('[type=search]').trigger('keyup.enter')
    await flushPromises()
    expect(wrapper.vm.$router.currentRoute.value.query).toEqual({ q: '冻干' })
  })

  it('requests confirmation before sending an old history thumbnail and keeps one copy', async () => {
    const thumbUrl = 'data:image/png;base64,Y2F0'
    const record = { id: 'old', thumbUrl, labels: ['猫粮'], resultCount: 1, searchedAt: new Date().toISOString() }
    localStorage.setItem(historyKey, JSON.stringify([record]))
    await mountSearchView()
    await wrapper.get('[aria-label="打开拍照搜商品"]').trigger('click')
    Array.from(document.querySelectorAll('button')).find(button => button.textContent.includes('查看图搜历史')).click()
    await flushPromises()
    document.querySelector('.search__history-main').click()
    await flushPromises()
    expect(recognizeVisualSearchImage).not.toHaveBeenCalled()
    expect(wrapper.get('.search__choice input').element.checked).toBe(false)
    await confirm()
    expect(recognizeVisualSearchImage.mock.calls[0][0]).toEqual({ imageDataUrl: thumbUrl })
    expect(JSON.parse(localStorage.getItem(historyKey))).toEqual([record])
  })

  it('cancels an in-flight request and ignores late results', async () => {
    const pending = Promise.withResolvers()
    recognizeVisualSearchImage.mockReturnValueOnce(pending.promise)
    await mountSearchView()
    await selectPhoto()
    await confirm()
    const { signal } = recognizeVisualSearchImage.mock.calls[0][1]
    expect(signal.aborted).toBe(false)
    await wrapper.get('.search__loading button').trigger('click')
    expect(signal.aborted).toBe(true)
    pending.resolve(response)
    await flushPromises()
    expect(wrapper.find('.search__results').exists()).toBe(false)
    expect(localStorage.getItem(historyKey)).toBeNull()
  })

  it('distinguishes missing photos, empty results and service errors', async () => {
    recognizeVisualSearchImage.mockResolvedValueOnce({ labels: [], matches: [], missingImages: 2 })
      .mockRejectedValueOnce(new Error('图片识别超时，请稍后重试。'))
    await mountSearchView()
    await selectPhoto()
    await confirm()
    expect(wrapper.text()).toContain('2 张商品图无法读取')
    expect(wrapper.text()).toContain('未找到相似商品')
    await selectPhoto()
    await confirm()
    expect(wrapper.text()).toContain('图片识别超时')
    expect(wrapper.text()).not.toContain('商品图无法读取')
    expect(wrapper.find('.search__results').exists()).toBe(false)
    expect(localStorage.getItem(historyKey)).toBeNull()
  })
})
