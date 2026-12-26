import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useComparison } from '@/stores/comparison'
import { useAuthStore } from '@/stores/auth'
import { lookupProducts } from '@/api/collection'
import CompareView from '@/views/CompareView.vue'

vi.mock('@/api/collection', () => ({ lookupProducts: vi.fn() }))
const cat = { id: 'a', title: '鸡肉粮', member_price: 39, stock: 1, pet_type: 'cat',
  specs: [{ group: '口味', options: ['鸡肉', '鱼肉'] }] }
const litter = { id: 'b', title: '猫砂', member_price: 22, stock: 0, pet_type: 'cat' }
beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  setActivePinia(createPinia())
})

async function open() {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: CompareView }] })
  const wrapper = mount(CompareView, { global: { plugins: [router], stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  return wrapper
}

it('keeps only three local ids, isolated by account, and tolerates blocked storage', () => {
  const store = useComparison()
  for (const id of ['a', 'b', 'c', 'd']) store.toggle(id)
  expect(store.ids).toEqual(['a', 'b', 'c'])
  useAuthStore().user = { id: 'guest' }
  expect(store.ids).toEqual([])
  store.toggle('d')
  useAuthStore().user = null
  expect(store.ids).toEqual(['a', 'b', 'c'])
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error() })
  try {
    store.toggle('a')
    expect(store.ids).toEqual(['b', 'c'])
  } finally { blocked.mockRestore() }
})

it('orders live columns, distinguishes missing products, and hides only shared values', async () => {
  const store = useComparison()
  for (const id of ['a', 'gone', 'b']) store.toggle(id)
  lookupProducts.mockResolvedValue({ list: [litter, cat] })
  const page = await open()
  expect(page.findAll('thead th').map(th => th.text())).toEqual(['鸡肉粮', '商品已下架', '猫砂'])
  expect(page.text()).toContain('猫咪')
  expect(page.text()).toContain('已售罄')
  await page.get('.diff').trigger('click')
  expect(page.text()).not.toContain('猫咪')
  expect(page.text()).toContain('鸡肉、鱼肉')
  expect(page.findAll('.price').map(td => td.text())).toEqual(['¥39', '—', '¥22'])
  await page.get('[aria-label="移除商品已下架"]').trigger('click')
  expect(store.ids).toEqual(['a', 'b'])
  page.unmount()
})

it('does not lose the selection on failure or show an old response after a profile switch', async () => {
  const store = useComparison()
  store.toggle('a')
  let resolve
  lookupProducts.mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(new Promise(done => { resolve = done }))
    .mockResolvedValueOnce({ list: [litter] })
  const page = await open()
  expect(page.text()).toContain('暂时无法加载')
  expect(store.ids).toEqual(['a'])
  await page.get('.refresh').trigger('click')
  useAuthStore().user = { id: '2' }
  store.toggle('b')
  await flushPromises()
  resolve({ list: [cat] })
  await flushPromises()
  expect(page.text()).toContain('猫砂')
  expect(page.text()).not.toContain('鸡肉粮')
  store.clear()
  await flushPromises()
  expect(page.text()).toContain('还没挑选商品')
  page.unmount()
})
