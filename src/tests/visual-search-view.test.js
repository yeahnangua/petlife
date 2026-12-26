import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import { describe, expect, it, vi } from 'vitest'
import { recognizeVisualSearchImage, scoreVisualSearchProducts } from '@/api/public'
import { buildProductImageSimilarities, loadImageElement, loadMobileNetModel, recognizeImageElement } from '@/lib/imageRecognition'
import { useCatalogStore } from '@/stores/catalog'
import SearchView from '@/views/SearchView.vue'

vi.mock('@/api/public', () => ({
  getVisualSearchOptions: vi.fn().mockResolvedValue({ vision: true, scoring: true }),
  getCategories: vi.fn(),
  getProductDetail: vi.fn(),
  getProducts: vi.fn(),
  getServiceDetail: vi.fn(),
  getServices: vi.fn(),
  getStoreSlots: vi.fn(),
  getStores: vi.fn(),
  recognizeVisualSearchImage: vi.fn().mockResolvedValue(null),
  scoreVisualSearchProducts: vi.fn().mockResolvedValue({
    aiSimilarities: {
      'p-001': 96,
      'p-004': 35
    },
    labels: ['主粮包装'],
    model: 'deepseek-test-model'
  })
}))

vi.mock('@/lib/searchPhoto', () => ({
  prepareSearchPhoto: vi.fn().mockResolvedValue({
    preview: 'data:image/jpeg;base64,cHJldmlldw==',
    thumbnail: 'data:image/jpeg;base64,dGlueQ=='
  })
}))

vi.mock('@/lib/imageRecognition', () => ({
  buildProductImageSimilarities: vi.fn().mockResolvedValue({
    'p-001': 94,
    'p-004': 30
  }),
  loadImageElement: vi.fn().mockResolvedValue({ src: '/images/history-cat.png' }),
  loadMobileNetModel: vi.fn().mockResolvedValue({}),
  recognizeImageElement: vi.fn().mockResolvedValue({
    source: 'mobilenet',
    labels: ['tabby cat', 'packet package', 'pet food', 'dry kibble', 'cat snack', 'pet bowl'],
    keywords: ['tabby', 'cat', 'packet', 'package', 'pet', 'food', 'dry', 'kibble', 'snack', 'bowl'],
    petType: 'cat',
    categoryHints: ['food'],
    displayLabels: ['猫粮', '主粮包装'],
    embedding: [1, 0, 0],
    predictions: [
      { label: 'tabby cat', score: 0.82 },
      { label: 'packet package', score: 0.64 },
      { label: 'pet food', score: 0.61 },
      { label: 'dry kibble', score: 0.57 },
      { label: 'cat snack', score: 0.49 },
      { label: 'pet bowl', score: 0.45 }
    ]
  })
}))

const defaultCatalogProducts = [
  {
    id: 'p-001',
    category: 'food',
    title: '鲜肉全价猫粮',
    subtitle: '低敏冷鲜配方',
    petType: 'cat',
    stockStatus: 'inStock',
    memberPrice: 248,
    originalPrice: 298,
    cover: '/images/products/cat-food.svg',
    rating: 4.9,
    sold: 12800
  },
  {
    id: 'p-004',
    category: 'toy',
    title: '羽毛逗猫棒套装',
    subtitle: '互动消耗',
    petType: 'cat',
    stockStatus: 'inStock',
    memberPrice: 42,
    cover: '/images/products/cat-wand.svg',
    rating: 4.6,
    sold: 3200
  }
]

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((innerResolve, innerReject) => {
    resolve = innerResolve
    reject = innerReject
  })

  return { promise, resolve, reject }
}

async function flushPending() {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

async function mountSearchView({ catalogProducts = defaultCatalogProducts } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const catalogStore = useCatalogStore()

  catalogStore.fetchVisualSearchProducts = vi.fn().mockResolvedValue({
    list: catalogProducts, total: catalogProducts.length, next: null
  })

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

  return mount(SearchView, {
    attachTo: document.body,
    global: {
      plugins: [router, pinia]
    }
  })
}

describe('SearchView visual search flow', () => {
  it('does not load MobileNet on entry or while choosing a photo', async () => {
    vi.mocked(loadMobileNetModel).mockClear()
    const wrapper = await mountSearchView()

    await wrapper.get('[aria-label="打开拍照搜商品"]').trigger('click')
    expect(loadMobileNetModel).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('renders the visual search entry and action sheet choices', async () => {
    const wrapper = await mountSearchView()

    expect(wrapper.text()).toContain('拍照搜商品')
    expect(wrapper.find('[aria-label="打开拍照搜商品"]').exists()).toBe(true)

    await wrapper.find('[aria-label="打开拍照搜商品"]').trigger('click')

    expect(document.body.textContent).toContain('拍照搜索')
    expect(document.body.textContent).toContain('从相册选择')
    expect(document.body.textContent).toContain('查看图搜历史')

    wrapper.unmount()
  })

  it('recognizes the selected image before showing visual search matches', async () => {
    vi.mocked(recognizeImageElement).mockClear()
    vi.mocked(buildProductImageSimilarities).mockClear()
    vi.mocked(scoreVisualSearchProducts).mockClear()
    const wrapper = await mountSearchView()

    await wrapper.findAll('button').find((button) => button.text() === '使用示例图').trigger('click')
    await wrapper.vm.$nextTick()
    await wrapper.findAll('.search__choice input')[1].setValue(true)
    await wrapper.findAll('button').find((button) => button.text() === '确认识别').trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.vm.$nextTick()

    expect(recognizeImageElement).toHaveBeenCalledTimes(1)
    expect(buildProductImageSimilarities).toHaveBeenCalledWith(
      expect.any(Array),
      [1, 0, 0],
      { cancelled: expect.any(Function), signal: expect.any(AbortSignal), onProgress: expect.any(Function) }
    )
    expect(scoreVisualSearchProducts).toHaveBeenCalledWith({
      recognition: expect.objectContaining({
        labels: ['tabby cat', 'packet package', 'pet food', 'dry kibble', 'cat snack', 'pet bowl'],
        keywords: ['tabby', 'cat', 'packet', 'package', 'pet', 'food', 'dry', 'kibble', 'snack', 'bowl'],
        petType: 'cat',
        displayLabels: ['猫粮', '主粮包装']
      }),
      products: expect.arrayContaining([
        expect.objectContaining({
          id: 'p-001',
          title: '鲜肉全价猫粮',
          subtitle: '低敏冷鲜配方',
          tags: expect.any(Array)
        })
      ])
    }, { signal: expect.any(AbortSignal) })
    expect(wrapper.text()).toContain('找到')
    expect(wrapper.text()).toContain('主粮包装')
    expect(wrapper.findAll('.search__tags span').map((span) => span.text())).toContain('猫粮')
    expect(wrapper.find('.search__score-breakdown').exists()).toBe(true)
    expect(wrapper.text()).toContain('AI相似度 96%')
    expect(wrapper.text()).toContain('图片相似度 94%')
    expect(wrapper.text()).not.toContain('tabby cat')
    expect(wrapper.findAll('.search__tags span')).toHaveLength(3)

    wrapper.unmount()
  })

  it('shows MobileNet matches before slow backend vision recognition finishes', async () => {
    const originalCreateObjectURL = URL.createObjectURL
    const originalRevokeObjectURL = URL.revokeObjectURL
    const visionResult = createDeferred()
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:preview-cat')
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn()
    })
    vi.mocked(recognizeImageElement).mockClear()
    vi.mocked(recognizeVisualSearchImage).mockReturnValueOnce(visionResult.promise)
    vi.mocked(scoreVisualSearchProducts).mockClear()

    try {
      const wrapper = await mountSearchView()
      const input = wrapper.find('.search__file')
      const file = new File(['cat food bytes'], 'cat-food.png', { type: 'image/png' })

      Object.defineProperty(input.element, 'files', {
        configurable: true,
        value: [file]
      })
      input.element.dispatchEvent(new Event('change'))
      await flushPending()
      await wrapper.vm.$nextTick()
      await wrapper.findAll('.search__choice input')[1].setValue(true)
      await wrapper.findAll('button').find((button) => button.text() === '确认识别').trigger('click')
      await flushPending()
      await flushPending()
      await wrapper.vm.$nextTick()

      expect(recognizeVisualSearchImage).toHaveBeenCalledTimes(1)
      expect(vi.mocked(recognizeImageElement).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(recognizeVisualSearchImage).mock.invocationCallOrder[0]
      )
      expect(scoreVisualSearchProducts).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain('找到')
      expect(wrapper.text()).toContain('图片相似度 94%')
      expect(wrapper.text()).toContain('正在补充云端结果')

      visionResult.resolve({
        source: 'vision',
        labels: ['鲜肉全价猫粮'],
        keywords: ['猫粮'],
        petType: 'cat',
        categoryHints: ['food'],
        displayLabels: ['猫粮', '主粮包装']
      })
      await flushPending()
      await wrapper.vm.$nextTick()

      expect(scoreVisualSearchProducts).toHaveBeenCalledWith({
        recognition: expect.objectContaining({
          labels: ['鲜肉全价猫粮'],
          petType: 'cat',
          categoryHints: ['food'],
          displayLabels: ['猫粮', '主粮包装']
        }),
        products: expect.any(Array)
      }, { signal: expect.any(AbortSignal) })

      wrapper.unmount()
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        value: originalCreateObjectURL
      })
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        value: originalRevokeObjectURL
      })
    }
  })

  it('uses backend vision recognition for uploaded image data when available', async () => {
    const originalCreateObjectURL = URL.createObjectURL
    const originalRevokeObjectURL = URL.revokeObjectURL
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:preview-dog')
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn()
    })
    vi.mocked(recognizeVisualSearchImage).mockResolvedValueOnce({
      source: 'vision',
      labels: ['疯狂的小狗全价犬粮'],
      keywords: ['狗粮', '小型犬'],
      petType: 'dog',
      categoryHints: ['food'],
      displayLabels: ['狗粮', '犬粮包装']
    })
    vi.mocked(recognizeImageElement).mockResolvedValueOnce({
      source: 'mobilenet',
      labels: ['shampoo bottle'],
      keywords: ['shampoo', 'bottle'],
      petType: '',
      categoryHints: ['clean'],
      displayLabels: ['洗护用品'],
      embedding: [1, 0, 0],
      predictions: []
    })
    vi.mocked(scoreVisualSearchProducts).mockResolvedValueOnce({
      aiSimilarities: {
        'dog-food': 96
      },
      labels: ['洗护用品']
    })

    try {
      const wrapper = await mountSearchView({
        catalogProducts: [
          {
            id: 'dog-food',
            category: 'food',
            title: '疯狂的小狗全价犬粮',
            subtitle: '鸡肉鱼油小型犬配方',
            petType: 'dog',
            stockStatus: 'inStock',
            memberPrice: 69,
            cover: '/images/products/dog-food.svg',
            tags: ['狗粮', '犬粮']
          },
          {
            id: 'cat-clean',
            category: 'clean',
            title: '猫咪沐浴露',
            subtitle: '温和洗护',
            petType: 'cat',
            stockStatus: 'inStock',
            memberPrice: 39,
            cover: '/images/products/cat-shampoo.svg',
            tags: ['洗护']
          }
        ]
      })
      const input = wrapper.find('.search__file')
      const file = new File(['dog food bytes'], 'dog-food.png', { type: 'image/png' })

      Object.defineProperty(input.element, 'files', {
        configurable: true,
        value: [file]
      })
      input.element.dispatchEvent(new Event('change'))
      await flushPending()
      await wrapper.vm.$nextTick()
      await wrapper.findAll('.search__choice input')[1].setValue(true)
      await wrapper.findAll('button').find((button) => button.text() === '确认识别').trigger('click')
      await flushPending()
      await flushPending()
      await wrapper.vm.$nextTick()

      expect(recognizeVisualSearchImage).toHaveBeenCalledWith({
        imageDataUrl: 'data:image/jpeg;base64,cHJldmlldw=='
      }, { signal: expect.any(AbortSignal) })
      expect(scoreVisualSearchProducts).toHaveBeenCalledWith({
        recognition: expect.objectContaining({
          labels: ['疯狂的小狗全价犬粮'],
          keywords: ['狗粮', '小型犬'],
          petType: 'dog',
          categoryHints: ['food'],
          displayLabels: ['狗粮', '犬粮包装']
        }),
        products: expect.arrayContaining([
          expect.objectContaining({
            id: 'dog-food',
            title: '疯狂的小狗全价犬粮'
          })
        ])
      }, { signal: expect.any(AbortSignal) })
      expect(wrapper.findAll('.search__tags span').map((span) => span.text())).toContain('狗粮')
      expect(wrapper.text()).not.toContain('洗护用品')

      wrapper.unmount()
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        value: originalCreateObjectURL
      })
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        value: originalRevokeObjectURL
      })
    }
  })

  it('logs visual search debug payloads when debug mode is enabled', async () => {
    const consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {})
    localStorage.setItem('petlifeVisualSearchDebug', '1')
    const wrapper = await mountSearchView()

    try {
      await wrapper.findAll('button').find((button) => button.text() === '使用示例图').trigger('click')
      await wrapper.vm.$nextTick()
      await wrapper.findAll('.search__choice input')[1].setValue(true)
      await wrapper.findAll('button').find((button) => button.text() === '确认识别').trigger('click')
      await flushPending()
      await wrapper.vm.$nextTick()

      expect(consoleInfo).toHaveBeenCalledWith(
        '[PetLife visual-search]',
        'ai-request',
        expect.objectContaining({
          recognition: expect.objectContaining({
            petType: 'cat',
            displayLabels: ['猫粮', '主粮包装']
          })
        })
      )
    } finally {
      wrapper.unmount()
      localStorage.removeItem('petlifeVisualSearchDebug')
      consoleInfo.mockRestore()
    }
  })

  it('shows a visible fallback notice when AI similarity scoring fails', async () => {
    vi.mocked(scoreVisualSearchProducts).mockRejectedValueOnce(new Error('AI service request timed out'))
    const wrapper = await mountSearchView()

    await wrapper.findAll('button').find((button) => button.text() === '使用示例图').trigger('click')
    await wrapper.vm.$nextTick()
    await wrapper.findAll('.search__choice input')[1].setValue(true)
    await wrapper.findAll('button').find((button) => button.text() === '确认识别').trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('AI相似度暂不可用')
    expect(wrapper.text()).toContain('图片相似度 94%')

    wrapper.unmount()
  })

  it('shows image matches first and reranks when AI similarity returns', async () => {
    const aiResult = createDeferred()
    vi.mocked(scoreVisualSearchProducts).mockReturnValueOnce(aiResult.promise)
    vi.mocked(buildProductImageSimilarities).mockResolvedValueOnce({
      'p-001': 94,
      'p-004': 30
    })
    const wrapper = await mountSearchView()

    await wrapper.findAll('button').find((button) => button.text() === '使用示例图').trigger('click')
    await wrapper.vm.$nextTick()
    await wrapper.findAll('.search__choice input')[1].setValue(true)
    await wrapper.findAll('button').find((button) => button.text() === '确认识别').trigger('click')
    await flushPending()
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('正在补充云端结果')
    expect(wrapper.find('.search__ai-spinner').exists()).toBe(true)
    expect(wrapper.text()).toContain('图片相似度 94%')
    expect(wrapper.text()).not.toContain('AI相似度 96%')
    expect(wrapper.find('.search__card h3').text()).toBe('鲜肉全价猫粮')
    const recognitionTags = wrapper.findAll('.search__tags span').map((span) => span.text())

    aiResult.resolve({
      aiSimilarities: {
        'p-001': 10,
        'p-004': 100
      },
      labels: ['逗猫玩具']
    })
    await flushPending()
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).not.toContain('AI正在分析')
    expect(wrapper.find('.search__ai-spinner').exists()).toBe(false)
    expect(wrapper.text()).toContain('AI相似度 100%')
    expect(wrapper.findAll('.search__tags span').map((span) => span.text())).toEqual(recognitionTags)
    expect(wrapper.text()).not.toContain('逗猫玩具')
    expect(wrapper.text()).not.toContain('识别标签和逗猫玩具高度相关')
    expect(wrapper.find('.search__card h3').text()).toBe('羽毛逗猫棒套装')

    wrapper.unmount()
  })

  it('reruns a visual search history record from its stored image url', async () => {
    const historyImageElement = { src: '/images/history-cat.png' }
    vi.mocked(loadImageElement).mockResolvedValueOnce(historyImageElement)
    vi.mocked(recognizeImageElement).mockClear()
    localStorage.setItem('petlifeVisualSearchHistory', JSON.stringify([
      {
        id: 'history-1',
        thumbUrl: '/images/history-cat.png',
        labels: ['猫粮', '包装识别'],
        searchedAt: '2026-06-28T08:00:00.000Z',
        resultCount: 2,
        topProductId: 'p-001',
        topProductTitle: '鲜肉全价猫粮',
        favorite: false
      }
    ]))
    const wrapper = await mountSearchView()

    await wrapper.find('[aria-label="打开拍照搜商品"]').trigger('click')
    await wrapper.vm.$nextTick()
    document.body.querySelectorAll('button').forEach((button) => {
      if (button.textContent.includes('查看图搜历史')) {
        button.click()
      }
    })
    await wrapper.vm.$nextTick()
    document.body.querySelector('.search__history-main').click()
    await flushPending()
    await wrapper.vm.$nextTick()

    expect(loadImageElement).toHaveBeenCalledWith('/images/history-cat.png', { signal: expect.any(AbortSignal) })
    expect(recognizeImageElement).toHaveBeenCalledWith(historyImageElement)
    expect(wrapper.text()).toContain('找到')

    wrapper.unmount()
    localStorage.removeItem('petlifeVisualSearchHistory')
  })

  it('keeps photo search local by default and supports opting out of history', async () => {
    localStorage.removeItem('petlifeVisualSearchHistory')
    vi.mocked(recognizeVisualSearchImage).mockClear()
    vi.mocked(scoreVisualSearchProducts).mockClear()
    const wrapper = await mountSearchView()
    const input = wrapper.get('.search__file')
    Object.defineProperty(input.element, 'files', { value: [new File(['photo'], 'photo.png', { type: 'image/png' })] })
    await input.trigger('change')
    await flushPending()
    const [keep, enhance] = wrapper.findAll('.search__choice input')
    expect(enhance.element.checked).toBe(false)
    await keep.setValue(false)
    await wrapper.get('.search__preview-actions .button-primary').trigger('click')
    await flushPending()
    expect(wrapper.text()).toContain('本机识别')
    expect(recognizeVisualSearchImage).not.toHaveBeenCalled()
    expect(scoreVisualSearchProducts).not.toHaveBeenCalled()
    expect(localStorage.getItem('petlifeVisualSearchHistory')).toBeNull()
    await wrapper.get('[type=search]').setValue(' 冻干 ')
    await wrapper.get('[type=search]').trigger('keyup.enter')
    await flushPending()
    expect(wrapper.vm.$router.currentRoute.value.query).toEqual({ q: '冻干' })
    wrapper.unmount()
  })

  it('shows progress, cancels the next page and never scores abandoned photos', async () => {
    const wrapper = await mountSearchView()
    await wrapper.get('.search__actions .search__ghost').trigger('click')
    await flushPending()
    const pending = createDeferred()
    const fetchPage = useCatalogStore().fetchVisualSearchProducts
    fetchPage.mockResolvedValueOnce({ list: defaultCatalogProducts, next: 'p-004', total: 3 })
      .mockReturnValueOnce(pending.promise)
    vi.mocked(scoreVisualSearchProducts).mockClear()
    await wrapper.findAll('.search__choice input')[1].setValue(true)
    await wrapper.get('.search__preview-actions .button-primary').trigger('click')
    await flushPending()
    expect(wrapper.get('progress').element.value).toBe(2)
    const { after, signal } = fetchPage.mock.lastCall[0]
    expect(after).toBe('p-004')
    expect(signal.aborted).toBe(false)
    await wrapper.get('.search__loading button').trigger('click')
    expect(signal.aborted).toBe(true)
    pending.resolve({ list: [], next: null })
    await flushPending()
    expect(wrapper.find('.search__results').exists()).toBe(false)
    expect(scoreVisualSearchProducts).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('scores the strongest 24 local candidates including an exact match on the last page', async () => {
    const wrapper = await mountSearchView()
    await wrapper.get('.search__actions .search__ghost').trigger('click')
    await flushPending()
    const list = Array.from({ length: 100 }, (_, index) => ({ ...defaultCatalogProducts[0], id: 'x' + index }))
    const last = { ...defaultCatalogProducts[1], id: 'x100', title: '第 101 件' }
    useCatalogStore().fetchVisualSearchProducts.mockResolvedValueOnce({ list, total: 101, next: 'x99' })
      .mockResolvedValueOnce({ list: [last], next: null })
    vi.mocked(buildProductImageSimilarities).mockResolvedValueOnce({}).mockResolvedValueOnce({ x100: 100 })
    const pending = createDeferred()
    vi.mocked(scoreVisualSearchProducts).mockReturnValueOnce(pending.promise)
    await wrapper.findAll('.search__choice input')[1].setValue(true)
    await wrapper.get('.search__preview-actions .button-primary').trigger('click')
    await flushPending()
    const [{ products }, { signal }] = vi.mocked(scoreVisualSearchProducts).mock.lastCall
    expect(products).toHaveLength(24)
    expect(products[0].id).toBe('x100')
    expect(wrapper.get('.search__card h3').text()).toBe(last.title)
    await wrapper.get('.search__ai-warning button').trigger('click')
    expect(signal.aborted).toBe(true)
    pending.resolve({ aiSimilarities: { x100: 5 } })
    await flushPending()
    expect(wrapper.text()).not.toContain('AI相似度 5%')
    expect(wrapper.get('.search__card h3').text()).toBe(last.title)
    wrapper.unmount()
  })

  it('discards late failures when a search is cancelled', async () => {
    const pending = createDeferred()
    vi.mocked(recognizeImageElement).mockReturnValueOnce(pending.promise)
    const wrapper = await mountSearchView()
    await wrapper.get('.search__actions .search__ghost').trigger('click')
    await flushPending()
    await wrapper.get('.search__preview-actions .button-primary').trigger('click')
    await flushPending()
    await wrapper.get('.search__loading button').trigger('click')
    pending.reject(new Error('timed out'))
    await flushPending()
    expect(wrapper.get('.search__guide').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('timed out')
    wrapper.unmount()
  })

  it('stores uploaded visual search history with a durable image data url', async () => {
    const originalCreateObjectURL = URL.createObjectURL
    const originalRevokeObjectURL = URL.revokeObjectURL
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:preview-cat')
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn()
    })
    localStorage.removeItem('petlifeVisualSearchHistory')

    try {
      const wrapper = await mountSearchView()
      const file = new File(['history image bytes'], 'cat-food.png', { type: 'image/png' })
      const input = wrapper.find('.search__file')

      Object.defineProperty(input.element, 'files', {
        configurable: true,
        value: [file]
      })
      input.element.dispatchEvent(new Event('change'))
      await flushPending()
      await wrapper.vm.$nextTick()
      await wrapper.findAll('.search__choice input')[1].setValue(true)
      await wrapper.findAll('button').find((button) => button.text() === '确认识别').trigger('click')
      await flushPending()
      await flushPending()
      await wrapper.vm.$nextTick()

      const history = JSON.parse(localStorage.getItem('petlifeVisualSearchHistory') || '[]')
      expect(history[0].thumbUrl).toBe('data:image/jpeg;base64,dGlueQ==')
      expect(history[0].thumbUrl).not.toBe('blob:preview-cat')

      wrapper.unmount()
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        value: originalCreateObjectURL
      })
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        value: originalRevokeObjectURL
      })
      localStorage.removeItem('petlifeVisualSearchHistory')
    }
  })

  it('uses live catalog products when rendering visual search results', async () => {
    const wrapper = await mountSearchView({
      catalogProducts: [
        {
          id: 'p-001',
          category: 'food',
          title: '鲜肉全价猫粮',
          subtitle: '后台更新后的商品',
          petType: 'cat',
          stockStatus: 'inStock',
          memberPrice: 248,
          originalPrice: 298,
          cover: '/uploads/2026/04/product-updated.png',
          rating: 4.9,
          sold: 12800
        }
      ]
    })

    await wrapper.findAll('button').find((button) => button.text() === '使用示例图').trigger('click')
    await wrapper.vm.$nextTick()
    await wrapper.findAll('.search__choice input')[1].setValue(true)
    await wrapper.findAll('button').find((button) => button.text() === '确认识别').trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.vm.$nextTick()

    expect(buildProductImageSimilarities).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'p-001',
          cover: '/uploads/2026/04/product-updated.png'
        })
      ]),
      [1, 0, 0],
      { cancelled: expect.any(Function), signal: expect.any(AbortSignal), onProgress: expect.any(Function) }
    )
    expect(wrapper.find('.search__card-media img').attributes('src')).toBe('/uploads/2026/04/product-updated.png')

    wrapper.unmount()
  })
})
