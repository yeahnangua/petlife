import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { generateProductAiDraft } from '@/api/catalog'
import ProductFormDialog from '@/components/ProductFormDialog.vue'

vi.mock('@/api/catalog', () => ({
  generateProductAiDraft: vi.fn()
}))

const categories = [
  {
    id: 'cat-food',
    name: '主粮'
  }
]

function mountDialog(initialValue = {}) {
  return mount(ProductFormDialog, {
    props: {
      modelValue: true,
      categories,
      initialValue: {
        id: 'p_001',
        category_id: 'cat-food',
        title: '鲜肉全价猫粮',
        subtitle: '低敏冷鲜配方 · 成猫通用',
        pet_type: 'cat',
        price: 268,
        member_price: 248,
        original_price: 298,
        stock: 42,
        stock_status: 'inStock',
        badge: '热卖',
        tags: ['旧标签'],
        specs: [{ group: '旧规格', options: ['旧选项'] }],
        summary: ['旧摘要'],
        suitable_text: '旧适用描述',
        cover_url: '/uploads/product.jpg',
        status: 'active',
        image_urls: [],
        ...initialValue
      }
    },
    global: {
      stubs: {
        ConfirmDialog: { props: ['title'], template: '<div role="alertdialog">{{ title }}</div>' },
        UploadImageField: {
          props: ['modelValue', 'label', 'multiple'],
          template: '<div class="upload-image-field-stub">{{ label }}</div>'
        }
      }
    }
  })
}

describe('ProductFormDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fills a late default category without replacing a draft or a manual selection', async () => {
    const wrapper = mountDialog()
    await wrapper.setProps({ initialValue: null, categories: [] })
    const title = wrapper.get('input[required]')
    await title.setValue('我的新商品')
    const options = [...categories, { id: 'clean', name: '清洁' }]
    await wrapper.setProps({ categories: options })
    const select = wrapper.get('select[required]')
    expect(select.element.value).toBe('cat-food')
    await select.setValue('clean')
    await wrapper.setProps({ categories: [{ id: 'toy', name: '玩具' }, ...options] })
    expect(title.element.value).toBe('我的新商品')
    expect(select.element.value).toBe('clean')
    await wrapper.get('dialog').trigger('cancel')
    expect(wrapper.text()).toContain('放弃商品修改')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('keeps edits while the introduction is pending and ignores a response after switching products', async () => {
    let resolve
    generateProductAiDraft.mockImplementation(() => new Promise(done => { resolve = done }))
    const wrapper = mountDialog()
    const generate = wrapper.get('[data-test=generate-intro]')
    const tags = wrapper.get('[data-test=product-tags]')
    await generate.trigger('click')
    await tags.setValue('保留手改')
    resolve({ draft: { tags: ['覆盖'] } })
    await flushPromises()
    expect(tags.element.value).toBe('保留手改')
    expect(wrapper.text()).toContain('已保留手动编辑')
    await generate.trigger('click')
    await wrapper.setProps({ initialValue: { id: 'next', tags: ['下一件'] } })
    resolve({ draft: { tags: ['上一件'] } })
    await flushPromises()
    expect(tags.element.value).toBe('下一件')
    expect(wrapper.text()).not.toContain('已保留手动编辑')
  })

  it('blocks invalid raw options and saves trimmed, unique values after repair', async () => {
    const wrapper = mountDialog()
    const raw = wrapper.get('[data-test=product-specs]')
    const save = wrapper.get('footer .button-primary')
    for (const value of ['{', '{}', '[null]', '[{"group":"尺寸","options":["S"," S "]}]',
      '[{"group":"尺寸","options":["S|L"]}]', '[{"group":"尺寸","options":["S · L"]}]']) {
      await raw.setValue(value)
      await save.trigger('click')
      expect(wrapper.emitted('submit')).toBeUndefined()
    }
    await raw.setValue('[{"group":" 尺寸 ","options":["S ","L"]}]')
    await save.trigger('click')
    expect(wrapper.emitted('submit')[0][0].specs).toEqual([{ group: '尺寸', options: ['S', 'L'] }])
  })

  it('overwrites tags summary and suitable text from the AI intro draft api', async () => {
    generateProductAiDraft.mockResolvedValue({
      draft: {
        tags: ['低敏', '成猫', '鲜肉配方'],
        summary: ['鲜肉配方，适合作为成猫日常主粮', '颗粒适口，兼顾营养和消化负担'],
        suitable_text: '适合 1-8 岁成猫日常喂养'
      }
    })
    const wrapper = mountDialog()

    await wrapper.get('[data-test="generate-intro"]').trigger('click')
    await flushPromises()

    const tags = wrapper.get('[data-test="product-tags"]').element
    const summary = wrapper.get('[data-test="product-summary"]').element
    const suitable = wrapper.get('[data-test="product-suitable"]').element

    expect(generateProductAiDraft).toHaveBeenCalledWith({
      mode: 'intro',
      product: expect.objectContaining({
        category_id: 'cat-food',
        category_name: '主粮',
        pet_type: 'cat',
        pet_type_label: '猫咪',
        title: '鲜肉全价猫粮',
        subtitle: '低敏冷鲜配方 · 成猫通用',
        tags: ['旧标签'],
        summary: ['旧摘要'],
        suitable_text: '旧适用描述'
      })
    })
    expect(tags.value).toBe('低敏, 成猫, 鲜肉配方')
    expect(summary.value).toBe('鲜肉配方，适合作为成猫日常主粮\n颗粒适口，兼顾营养和消化负担')
    expect(suitable.value).toBe('适合 1-8 岁成猫日常喂养')
  })

  it('keeps intro fields unchanged and shows an error when intro generation fails', async () => {
    generateProductAiDraft.mockRejectedValue(new Error('AI service request failed'))
    const wrapper = mountDialog()

    await wrapper.get('[data-test="generate-intro"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('AI service request failed')
    expect(wrapper.get('[data-test="product-tags"]').element.value).toBe('旧标签')
    expect(wrapper.get('[data-test="product-summary"]').element.value).toBe('旧摘要')
    expect(wrapper.get('[data-test="product-suitable"]').element.value).toBe('旧适用描述')
  })

  it('applies the AI preview only after confirmation', async () => {
    const specs = [
      { group: '规格', options: ['1.5kg', '3kg', '6kg'] },
      { group: '口味', options: ['鸡肉', '三文鱼', '牛肉'] }
    ]
    generateProductAiDraft.mockResolvedValue({
      draft: { specs }
    })
    const wrapper = mountDialog()

    await wrapper.get('[data-test="open-specs-ai"]').trigger('click')
    await wrapper
      .get('[data-test="specs-ai-prompt"]')
      .setValue('规格有 1.5kg 3kg 和 6kg ，口味有鸡肉 三文鱼 和牛肉')
    await wrapper.get('[data-test="generate-specs-json"]').trigger('click')
    await flushPromises()

    const specsField = wrapper.get('[data-test="product-specs"]').element
    const expectedText = JSON.stringify(specs, null, 2)

    expect(generateProductAiDraft).toHaveBeenCalledWith({
      mode: 'specs',
      prompt: '规格有 1.5kg 3kg 和 6kg ，口味有鸡肉 三文鱼 和牛肉',
      product: expect.objectContaining({
        category_name: '主粮',
        pet_type: 'cat',
        title: '鲜肉全价猫粮',
        subtitle: '低敏冷鲜配方 · 成猫通用'
      })
    })
    expect(specsField.value).toContain('旧规格')
    expect(wrapper.get('.ai-modal__preview').text()).toBe(expectedText)
    await wrapper.get('[data-test=apply-specs]').trigger('click')
    expect(specsField.value).toBe(expectedText)
    expect(wrapper.text()).toContain('9 种组合')
  })

  it('does not call the AI draft api when the specs prompt is empty', async () => {
    const wrapper = mountDialog()

    await wrapper.get('[data-test="open-specs-ai"]').trigger('click')
    await wrapper.get('[data-test="generate-specs-json"]').trigger('click')

    expect(generateProductAiDraft).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('请输入规格描述')
  })

  it('keeps specs JSON unchanged and shows an error when specs generation fails', async () => {
    generateProductAiDraft.mockRejectedValue(new Error('AI generated invalid draft'))
    const wrapper = mountDialog()
    const originalSpecsText = JSON.stringify([{ group: '旧规格', options: ['旧选项'] }], null, 2)

    await wrapper.get('[data-test="open-specs-ai"]').trigger('click')
    await wrapper.get('[data-test="specs-ai-prompt"]').setValue('规格有 1.5kg')
    await wrapper.get('[data-test="generate-specs-json"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('AI generated invalid draft')
    expect(wrapper.get('[data-test="product-specs"]').element.value).toBe(originalSpecsText)
  })

  it('dims the product form background while the specs AI dialog is open', async () => {
    const wrapper = mountDialog()

    expect(wrapper.find('[data-test="specs-ai-backdrop"]').exists()).toBe(false)

    await wrapper.get('[data-test="open-specs-ai"]').trigger('click')

    expect(wrapper.get('[data-test="specs-ai-backdrop"]').classes()).toContain('ai-modal-backdrop')
  })
})
