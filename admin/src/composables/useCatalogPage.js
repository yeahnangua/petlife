import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useCatalogStore } from '@/stores/catalog'
import { listProducts, listServices } from '@/api/catalog'
import { serviceCategories } from '../../../src/content/catalog'

export function useCatalogPage(kind) {
  const products = kind === 'product'
  const key = products ? 'products' : 'services'
  const route = useRoute()
  const router = useRouter()
  const store = useCatalogStore()
  const pages = computed(() => store.pages[key])
  const rows = computed(() => store[key])
  const pending = ref(false)
  const reloading = ref(false)
  const error = ref('')
  const notice = ref('')
  const keyword = computed(() => typeof route.query.q === 'string' ? route.query.q.slice(0, 100).trim() : '')
  const query = ref(keyword.value)
  let timer
  let controller

  function update(changes, page = 1) {
    if (route.path !== '/' + key) return
    clearTimeout(timer)
    return router.replace({ query: {
      ...route.query, q: query.value.trim() || undefined, ...changes, page: page > 1 ? page : undefined
    } })
  }
  function search() {
    if (query.value.trim() === keyword.value) {
      pending.value = false
      return
    }
    update({})
  }
  watch(keyword, value => { query.value = value })
  watch(query, value => {
    clearTimeout(timer)
    pending.value = value.trim() !== keyword.value
    if (pending.value) timer = setTimeout(search, 250)
  })
  const stock = computed({
    get: () => products && ['soldOut', 'low', 'waiting'].includes(route.query.stock) ? route.query.stock : '',
    set: value => update({ stock: value || undefined, status: undefined })
  })
  const statusFilter = computed({
    get: () => !stock.value && ['active', 'inactive'].includes(route.query.status) ? route.query.status : 'all',
    set: value => update({ status: value === 'all' ? undefined : value })
  })
  const category = computed({
    get: () => !products && serviceCategories.some(c => c.id === route.query.category) ? route.query.category : '',
    set: value => update({ category: value || undefined })
  })
  const page = computed(() => Math.max(1, Math.min(100000, Math.floor(Number(route.query.page)) || 1)))
  const busy = computed(() => store.loading[key] || pending.value)

  async function refresh() {
    if (route.path !== '/' + key) return
    notice.value = ''
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    pending.value = query.value.trim() !== keyword.value
    error.value = ''
    const filters = {
      keyword: keyword.value, stock: stock.value, category: category.value,
      status: statusFilter.value === 'all' ? '' : statusFilter.value,
      page: page.value, pageSize: 20
    }
    try {
      if (products) await store.fetchProducts(filters, signal)
      else await store.fetchServices(filters, signal)
      if (signal.aborted) return
      const last = Math.max(1, pages.value.totalPages)
      if (!pending.value && filters.page > last) update({}, last)
    } catch (reason) {
      if (!signal.aborted) error.value = reason.message
    }
  }

  // A concurrent edit can move this item out of the current page or filter.
  async function latest(id) {
    reloading.value = true
    try {
      const request = products ? listProducts : listServices
      const { list } = await request({ id, page: 1, pageSize: 1 })
      const item = list.find(row => row.id === id)
      if (!item) throw new Error(products ? '该商品已删除' : '该服务已删除')
      return item
    } finally {
      reloading.value = false
    }
  }

  async function remove(id, revision, ask) {
    const item = rows.value.find(row => row.id === id)
    if (!item) return
    let result
    try {
      result = products ? await store.removeProduct(id, revision) : await store.removeService(id, revision, ask)
      if (!result) return
    } catch (reason) {
      if (![404, 409].includes(reason.status)) throw reason
      await refresh()
      store.error = reason.message
      return
    }
    await refresh()
    notice.value = result.status
      ? `「${item.title}」已下架，关联记录已保留。`
      : `已删除「${item.title}」。`
  }

  async function goPage(value) {
    await update({}, value)
    const heading = document.querySelector('.admin-list-page__header h2')
    heading?.focus({ preventScroll: true })
    heading?.closest('.admin-list-page__header').scrollIntoView({ block: 'start' })
  }

  watch([keyword, page, stock, statusFilter, category], refresh, { immediate: true })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    controller?.abort()
    store.loading[key] = false
    store.closeDialog(kind)
  })
  return { pages, rows, busy, error, notice, query, search, stock, statusFilter, category, latest, reloading, remove, refresh, goPage }
}
