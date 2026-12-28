import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { productPets } from '@/content/catalog'
import { useCatalogStore } from '@/stores/catalog'

function bound(value) {
  return typeof value === 'string' && /^\d{1,9}$/.test(value) ? String(Number(value)) : ''
}

// The URL is the source of truth. Slugs are resolved by the API in the same
// request as the count and results, even when the category has no matches.
export function productFilters(query) {
  const text = value => typeof value === 'string' ? value.trim() : ''
  const min = bound(query.minPrice)
  const max = bound(query.maxPrice)
  const invalid = min && max && Number(min) > Number(max)
  return {
    petType: productPets.find(item => item.value === query.pet)?.value || '',
    categoryId: text(query.category),
    keyword: text(query.q).slice(0, 80),
    drops: query.drops === '1' ? '1' : '',
    available: query.available === '1' ? '1' : '',
    sort: ['popular', 'priceAsc', 'priceDesc', 'rating'].includes(query.sort) ? query.sort : '',
    minPrice: invalid ? '' : min,
    maxPrice: invalid ? '' : max,
    page: Math.max(1, Math.min(100000, Math.trunc(Number(text(query.page))) || 1)),
    pageSize: 12
  }
}

export function useProductBrowser() {
  const route = useRoute()
  const router = useRouter()
  const store = useCatalogStore()
  const path = route.path
  const filters = computed(() => productFilters(route.query))
  const activePet = computed({
    get: () => filters.value.petType,
    set: pet => update({ pet, category: '' })
  })
  const activeId = computed(() => {
    if (!filters.value.categoryId) return ''
    if (store.loading.products || store.error.products) return filters.value.categoryId
    return store.productFilters.categoryId || filters.value.categoryId
  })
  function update(changes) {
    const query = { ...route.query, page: '', ...changes }
    for (const key of Object.keys(query)) {
      if (query[key] === '' || query[key] == null) delete query[key]
    }
    return router.replace({ path, query })
  }
  function clear() {
    return router.replace({ path })
  }
  async function load() {
    if (route.path !== path) return
    const requested = filters.value
    await store.fetchProductList(requested)
    const pages = store.productPagination.totalPages
    if (route.path === path && requested === filters.value && !store.loading.products &&
        !store.error.products && requested.page > Math.max(1, pages)) {
      update({ page: pages > 1 ? pages : '' })
    }
  }
  watch(filters, load, { immediate: true })
  // Scroll the strip only, leaving browser history position untouched.
  function followCategory(scroller) {
    watch([activeId, () => store.categories], () => {
      const list = scroller.value
      const active = list?.querySelector('[aria-pressed=true]')
      if (active && list.scrollWidth > list.clientWidth) {
        list.scrollLeft = active.offsetLeft + (active.offsetWidth - list.clientWidth) / 2
      }
    }, { flush: 'post' })
  }
  return { store, filters, activePet, activeId, update, clear, load, followCategory }
}
