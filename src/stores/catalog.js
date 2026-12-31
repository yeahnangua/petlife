import { buildStoreDates, withStoreWeek } from '@/lib/storeTime'
import { defineStore } from 'pinia'
import {
  getVisualCatalog,
  getProductDetail,
  getProducts,
  getServiceDetail,
  getServices,
  getStoreSlots,
  getStores
} from '@/api/public'
import {
  adaptCategory,
  adaptProduct,
  adaptProductDetail,
  adaptService,
  adaptServiceDetail,
  adaptStore,
  adaptStoreSlot
} from '@/adapters/catalog'

function createPagination(overrides = {}) {
  return {
    page: 1,
    pageSize: 10,
    total: 0,
    totalPages: 0,
    ...overrides
  }
}

function createProductFilters(overrides = {}) {
  return {
    petType: 'cat',
    categoryId: '',
    keyword: '',
    page: 1,
    pageSize: 6,
    ...overrides
  }
}

function createServiceFilters(overrides = {}) {
  return {
    petType: 'cat',
    category: '',
    page: 1,
    pageSize: 20,
    ...overrides
  }
}

function createLoadingState() {
  return {
    home: false,
    homeServices: false,
    products: false,
    productDetail: false,
    services: false,
    serviceDetail: false,
    stores: false,
    slots: false
  }
}

function createErrorState() {
  return {
    home: '',
    homeServices: '',
    products: '',
    productDetail: '',
    services: '',
    serviceDetail: '',
    stores: '',
    slots: ''
  }
}

function getErrorMessage(error) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

export const useCatalogStore = defineStore('catalog', {
  state: () => ({
    // Ignore late responses after a filter or route has changed.
    requests: { home: 0, homeServices: 0, products: 0, services: 0, productDetail: 0, serviceDetail: 0, slots: 0 },
    categories: [],
    categoryName: '',
    productAlternatives: [],
    homeProducts: [],
    homeServices: [],
    productList: [],
    productPagination: createPagination({ pageSize: 6 }),
    productFilters: createProductFilters(),
    currentProduct: null,
    relatedProducts: [],
    serviceList: [],
    servicePagination: createPagination({ pageSize: 20 }),
    serviceFilters: createServiceFilters(),
    currentService: null,
    serviceStores: [],
    serviceDates: buildStoreDates(),
    serviceSlots: [],
    selectedStoreId: '',
    selectedSlotDate: '',
    loading: createLoadingState(),
    error: createErrorState()
  }),
  getters: {
    categoryTotal: state => state.categories.reduce((sum, item) => sum + (item.count || 0), 0),
    serviceHasBookableSlot: (state) => !state.loading.slots && state.serviceSlots.some((slot) => slot.available)
  },
  actions: {
    async fetchHomeData(petType = 'cat', options) {
      await Promise.allSettled([
        this.fetchHomeProducts(petType, options),
        this.fetchHomeServices(petType)
      ])
    },

    async fetchHomeProducts(petType, options = {}) {
      const request = ++this.requests.home
      this.loading.home = true
      this.error.home = ''
      this.homeProducts = []
      try {
        const data = await getProducts({ petType, page: 1, pageSize: 8, sort: 'popular', ...options })
        if (request === this.requests.home) this.homeProducts = (data.list || []).map(adaptProduct)
      } catch (error) {
        if (request === this.requests.home) this.error.home = getErrorMessage(error)
      } finally {
        if (request === this.requests.home) this.loading.home = false
      }
    },

    async fetchHomeServices(petType) {
      const request = ++this.requests.homeServices
      this.loading.homeServices = true
      this.error.homeServices = ''
      this.homeServices = []
      try {
        const data = await getServices({ petType, page: 1, pageSize: 4 })
        if (request === this.requests.homeServices) this.homeServices = (data.list || []).map(adaptService)
      } catch (error) {
        if (request === this.requests.homeServices) this.error.homeServices = getErrorMessage(error)
      } finally {
        if (request === this.requests.homeServices) this.loading.homeServices = false
      }
    },

    async fetchProductList(filters = {}) {
      const request = ++this.requests.products
      this.loading.products = true
      this.error.products = ''

      const nextFilters = createProductFilters(filters)

      try {
        const data = await getProducts({ ...nextFilters, facets: '1' })
        if (request !== this.requests.products) return
        this.categoryName = data.categoryName || ''
        this.productAlternatives = data.alternatives || []
        this.categories = (data.categories || []).map(item => ({ ...adaptCategory(item), count: item.count }))
        this.productFilters = { ...nextFilters, categoryId: data.categoryId ?? nextFilters.categoryId }
        this.productList = (data.list || []).map(adaptProduct)
        this.productPagination = createPagination(data.pagination || { pageSize: nextFilters.pageSize })
      } catch (error) {
        if (request !== this.requests.products) return
        this.error.products = getErrorMessage(error)
        this.categoryName = ''
        this.productAlternatives = []
        this.categories = []
        this.productList = []
        this.productPagination = createPagination({ pageSize: nextFilters.pageSize })
      } finally {
        if (request === this.requests.products) this.loading.products = false
      }
    },

    async fetchVisualSearchProducts(options = {}) {
      const page = await getVisualCatalog(options)
      return { ...page, list: page.list.map(adaptProduct) }
    },

    async fetchProductDetail(id) {
      const request = ++this.requests.productDetail
      this.loading.productDetail = true
      this.error.productDetail = ''

      try {
        const detailData = await getProductDetail(id)
        const currentProduct = adaptProductDetail(detailData.item)
        const relatedPetType = currentProduct.petType === 'all' ? 'cat' : currentProduct.petType
        if (request !== this.requests.productDetail) return
        this.currentProduct = currentProduct
        this.relatedProducts = []
        this.loading.productDetail = false
        const relatedData = await getProducts({ petType: relatedPetType, page: 1, pageSize: 5 })
          .catch(() => ({ list: [] }))

        if (request !== this.requests.productDetail) return
        this.relatedProducts = (relatedData.list || [])
          .map(adaptProduct)
          .filter((item) => item.id !== id)
          .slice(0, 4)
      } catch (error) {
        if (request !== this.requests.productDetail) return
        this.error.productDetail = getErrorMessage(error)
        this.currentProduct = null
        this.relatedProducts = []
      } finally {
        if (request === this.requests.productDetail) this.loading.productDetail = false
      }
    },

    async fetchServiceList(filters = {}) {
      const request = ++this.requests.services
      this.loading.services = true
      this.error.services = ''

      const nextFilters = createServiceFilters(filters)
      try {
        const data = await getServices(nextFilters)
        if (request !== this.requests.services) return
        this.serviceFilters = nextFilters
        this.serviceList = (data.list || []).map(adaptService)
        this.servicePagination = createPagination(data.pagination || { pageSize: nextFilters.pageSize })
      } catch (error) {
        if (request !== this.requests.services) return
        this.error.services = getErrorMessage(error)
        this.serviceList = []
        this.servicePagination = createPagination({ pageSize: nextFilters.pageSize })
      } finally {
        if (request === this.requests.services) this.loading.services = false
      }
    },

    async fetchServiceDetail(id, selection = {}) {
      const request = ++this.requests.serviceDetail
      ++this.requests.slots
      this.loading.slots = false
      this.loading.serviceDetail = true
      this.loading.stores = true
      this.error.serviceDetail = ''
      this.error.stores = ''
      this.error.slots = ''
      this.currentService = null
      this.serviceStores = []
      this.serviceSlots = []
      this.serviceDates = buildStoreDates()
      this.selectedStoreId = ''
      this.selectedSlotDate = ''

      // Start both requests now. A late or failed store lookup must not hide
      // the service, or expose a previous service's booking controls.
      const stores = getStores().then(data => ({ data }), error => ({ error }))
      try {
        const detail = await getServiceDetail(id)
        if (request !== this.requests.serviceDetail) return
        this.currentService = { ...adaptServiceDetail(detail.item), storeOptions: [], timeSlots: [] }
      } catch (error) {
        if (request !== this.requests.serviceDetail) return
        this.error.serviceDetail = getErrorMessage(error)
        this.loading.stores = false
        return
      } finally {
        if (request === this.requests.serviceDetail) this.loading.serviceDetail = false
      }
      // Callers restoring a booking still await the complete initial selection.
      await this.fetchServiceStores(stores, selection)
    },

    async fetchServiceStores(pending, selection = {}) {
      if (!this.currentService || (!pending && this.loading.stores)) return
      const request = this.requests.serviceDetail
      this.error.stores = ''
      this.loading.stores = true
      try {
        const result = pending ? await pending : { data: await getStores() }
        if (request !== this.requests.serviceDetail) return
        if (result.error) throw result.error
        this.serviceStores = (result.data.list || []).map(adaptStore)
          .filter(item => item.status === 'active' || !item.status)
        this.currentService.storeOptions = this.serviceStores
        this.selectedStoreId = this.serviceStores.find(row => row.id === selection.store)?.id || this.serviceStores[0]?.id || ''
        this.selectedSlotDate = this.serviceDates.find(row => row.date === selection.date)?.date || this.serviceDates[0]?.date || ''
      } catch (error) {
        if (request === this.requests.serviceDetail) this.error.stores = getErrorMessage(error)
        return
      } finally {
        if (request === this.requests.serviceDetail) this.loading.stores = false
      }
      // Checkout reads the week alongside pets and coupons using its own store.
      if (this.selectedStoreId && !selection.deferSlots) await this.fetchServiceSlots()
    },

    async fetchServiceSlots({ serviceId, storeId, date } = {}) {
      const targetServiceId = serviceId || this.currentService?.id
      const targetStoreId = storeId || this.selectedStoreId
      const targetDate = date || this.selectedSlotDate

      if (!targetServiceId || !targetStoreId || !targetDate) {
        this.serviceSlots = []
        return []
      }

      if (targetStoreId !== this.selectedStoreId) {
        this.serviceDates = this.serviceDates.map(({ date, label, weekday }) => ({ date, label, weekday }))
      }
      // Keep the current day's buttons mounted while rechecking the same schedule.
      const sameSchedule = targetStoreId === this.selectedStoreId && targetDate === this.selectedSlotDate &&
        targetServiceId === this.currentService?.id
      if (!sameSchedule) {
        this.serviceSlots = []
        if (this.currentService) this.currentService.timeSlots = []
      }
      this.selectedStoreId = targetStoreId
      this.selectedSlotDate = targetDate
      const request = ++this.requests.slots
      this.loading.slots = true
      this.error.slots = ''

      try {
        const data = await getStoreSlots(targetStoreId, {
          date: targetDate,
          serviceId: targetServiceId,
          week: 1
        })
        if (request !== this.requests.slots) return []
        const slots = (data.list || []).map(adaptStoreSlot)
        if (Array.isArray(data.week) && data.week.length) {
          const first = data.week[0].date
          this.serviceDates = withStoreWeek(data.week)
          if (!data.week.some(day => day.date === targetDate)) {
            return await this.fetchServiceSlots({ date: first })
          }
        }
        this.serviceSlots = slots

        if (this.currentService) {
          this.currentService.timeSlots = slots
        }

        return slots
      } catch (error) {
        if (request !== this.requests.slots) return []
        this.error.slots = getErrorMessage(error)
        this.serviceSlots = []
        if (this.currentService) this.currentService.timeSlots = []
        return []
      } finally {
        if (request === this.requests.slots) this.loading.slots = false
      }
    },

    async selectServiceStore(storeId) {
      return this.fetchServiceSlots({ storeId })
    },

    async selectServiceDate(date) {
      return this.fetchServiceSlots({ date })
    }
  }
})
