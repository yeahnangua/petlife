import { parsePositiveInt, parsePagination, formatPagination } from '../utils/pagination.js'
import { serviceCategories } from '../utils/serviceCategory.js'
import { slotAvailability, weekAvailability } from './storeSchedule.js'
import { reconcileWaitlist } from './bookingWaitlist.js'
import { AppError } from '../utils/appError.js'
import { listEnabledCategories, resolveCategory } from '../repositories/categoryRepository.js'
import {
  countProducts,
  suggestProducts,
  productFacets,
  findProductById,
  listProductImages,
  listActiveProductsByIds,
  listVisualProducts,
  listProducts
} from '../repositories/productRepository.js'
import {
  countServices,
  findActiveServiceById,
  listServiceImages,
  listServices
} from '../repositories/serviceRepository.js'
import { findActiveStoreById, listActiveStores } from '../repositories/storeRepository.js'
import { listEnabledTimeSlots } from '../repositories/timeSlotRepository.js'
import { requireDateString } from '../utils/validators.js'

function parseJsonArray(value) {
  if (!value) return []
  return JSON.parse(value)
}

export function mapProduct(row) {
  return {
    id: row.id,
    category_id: row.category_id,
    category_slug: row.category_slug,
    title: row.title,
    subtitle: row.subtitle,
    pet_type: row.pet_type,
    ...(row.price_drop && { price_drop: row.price_drop }),
    price: row.price,
    member_price: row.member_price,
    original_price: row.original_price,
    stock: row.stock,
    stock_status: row.stock_status,
    badge: row.badge || null,
    tags: parseJsonArray(row.tags_json),
    specs: parseJsonArray(row.specs_json),
    summary: parseJsonArray(row.summary_json),
    suitable_text: row.suitable_text,
    cover_url: row.cover_url,
    status: row.status,
    rating: row.display_rating ?? row.rating,
    review_count: row.verified_count || row.review_count,
    verified_count: row.verified_count || 0,
    sold_count: row.sold_count
  }
}

function mapService(row) {
  return {
    category: row.category,
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    pet_type: row.pet_type,
    price: row.price,
    member_price: row.member_price,
    original_price: row.original_price,
    duration_minutes: row.duration_minutes,
    badge: row.badge || null,
    highlights: parseJsonArray(row.highlights_json),
    summary: parseJsonArray(row.summary_json),
    notice: parseJsonArray(row.notice_json),
    cover_url: row.cover_url,
    status: row.status,
    rating: row.display_rating ?? row.rating,
    review_count: row.verified_count || row.review_count,
    verified_count: row.verified_count || 0
  }
}

export function getCategories(db) {
  return listEnabledCategories(db)
}

function priceBound(value) {
  if (value == null || value === '') return undefined
  if (!['number', 'string'].includes(typeof value) || !/^\d{1,9}$/.test(value)) {
    throw new AppError(400, 40000, '请输入有效的整数金额')
  }
  return Number(value)
}

// Only offer changes that actually return products. Never silently drop
// a customer's choice of pet or rewrite an exact search.
function searchAlternatives(db, filters, categories) {
  const choices = []
  function add(kind, change) {
    const count = countProducts(db, { ...filters, ...change })
    if (count) choices.push({ kind, count, ...(change.keyword && { keyword: change.keyword }) })
    return count
  }

  // Try a bounded set of two-word splits for short Chinese queries such as
  // 无谷猫粮 or 三文鱼猫粮. Keep both terms, including applicable filters.
  if (/^\p{Script=Han}{4,8}$/u.test(filters.keyword)) {
    const chars = Array.from(filters.keyword)
    for (let i = chars.length - 2; i >= 2; i--) {
      const keyword = chars.slice(0, i).join('') + ' ' + chars.slice(i).join('')
      if (add('split', { keyword })) break
    }
  }
  if (filters.categoryId) {
    const count = categories.reduce((n, row) => n + row.count, 0)
    if (count) choices.push({ kind: 'category', count })
  }
  if (filters.minPrice != null || filters.maxPrice != null) add('price', { minPrice: null, maxPrice: null })
  if (filters.available) add('stock', { available: false })
  if (filters.drops) add('drops', { drops: false })
  if (!choices.length && filters.keyword) add('keyword', { keyword: '' })
  return choices
}

export function getProducts(db, query = {}) {
  const pagination = parsePagination(query)
  const text = (value) => typeof value === 'string' ? value.trim() : ''
  const filters = {
    categoryId: text(query.categoryId),
    keyword: text(query.keyword).slice(0, 80).normalize('NFKC'),
    minPrice: priceBound(query.minPrice),
    maxPrice: priceBound(query.maxPrice),
    petType: text(query.petType),
    available: query.available === '1',
    drops: query.drops === '1',
    sort: query.sort
  }

  if (filters.minPrice > filters.maxPrice) throw new AppError(400, 40000, '最低价不能高于最高价')
  if (filters.petType && !['cat', 'dog', 'all'].includes(filters.petType)) {
    throw new AppError(400, 40000, '无效的宠物类型')
  }
  const category = filters.categoryId && resolveCategory(db, filters.categoryId)
  if (category) filters.categoryId = category.id
  if (query.suggest === '1') return { list: filters.keyword ? suggestProducts(db, filters) : [] }
  const categories = query.facets === '1' ? productFacets(db, filters) : null
  let total
  if (!categories) total = countProducts(db, filters)
  else if (filters.categoryId) total = categories.find(row => row.id === filters.categoryId)?.count ?? 0
  else total = categories.reduce((sum, row) => sum + row.count, 0)
  const list = total ? listProducts(db, filters, pagination).map(mapProduct) : []
  const alternatives = !total && categories ? searchAlternatives(db, filters, categories) : []

  return {
    list,
    ...(alternatives.length && { alternatives }),
    ...(categories && {
      categories,
      categoryId: filters.categoryId,
      categoryName: category?.is_enabled ? category.name : ''
    }),
    pagination: formatPagination(pagination.page, pagination.pageSize, total)
  }
}

export function getVisualCatalog(db, { after = '', sample } = {}) {
  if (typeof after !== 'string' || after.length > 128) {
    throw new AppError(400, 40000, '无效的商品位置')
  }
  const { rows, total, next } = listVisualProducts(db, after, sample === '1' ? 1 : 100)
  return {
    list: rows.map(({ tags_json, summary_json, ...item }) => ({
      ...item, tags: parseJsonArray(tags_json), summary: parseJsonArray(summary_json)
    })),
    total, next
  }
}

export function productIds(value) {
  if (!Array.isArray(value) || value.length > 100 ||
    value.some(id => typeof id !== 'string' || !id || id.length > 128)) {
    throw new AppError(400, 40000, 'invalid product ids')
  }
  return [...new Set(value)]
}

export function lookupProducts(db, value) {
  const ids = productIds(value)
  const rows = new Map(listActiveProductsByIds(db, ids).map(row => [row.id, mapProduct(row)]))
  return ids.map(id => rows.get(id)).filter(Boolean)
}

export function getProductDetail(db, productId) {
  const product = findProductById(db, productId)
  if (!product) {
    throw new AppError(404, 40400, 'product not found')
  }

  return {
    ...mapProduct(product),
    product_images: listProductImages(db, productId)
  }
}

export function getServices(db, query = {}) {
  const pagination = parsePagination(query)
  if ((query.category && !serviceCategories.includes(query.category)) ||
      (query.petType && !['cat', 'dog', 'all'].includes(query.petType))) {
    throw new AppError(400, 40000, '无效的服务分类或宠物类型')
  }
  const filters = {
    petType: query.petType,
    category: query.category,
    maxMinutes: parsePositiveInt(query.maxMinutes, null, 'maxMinutes'),
    keyword: typeof query.keyword === 'string' ? query.keyword.trim().slice(0, 80) : '',
    sort: query.sort
  }

  const total = countServices(db, filters)
  const list = listServices(db, filters, pagination).map(mapService)

  return {
    list,
    pagination: formatPagination(pagination.page, pagination.pageSize, total)
  }
}

export function getServiceDetail(db, serviceId) {
  const service = findActiveServiceById(db, serviceId)
  if (!service) {
    throw new AppError(404, 40400, 'service not found')
  }

  return {
    ...mapService(service),
    service_images: listServiceImages(db, serviceId)
  }
}

export function getStores(db) {
  return listActiveStores(db)
}

export function getStoreSlots(db, storeId, query = {}) {
  const bookingDate = typeof query.date === 'string' ? query.date.trim() : ''
  const serviceId = typeof query.serviceId === 'string' ? query.serviceId.trim() : ''

  if (!bookingDate) {
    throw new AppError(400, 40000, 'date is required')
  }

  requireDateString(bookingDate, 'date')

  if (!serviceId) {
    throw new AppError(400, 40000, 'serviceId is required')
  }

  const store = findActiveStoreById(db, storeId)
  if (!store) {
    throw new AppError(404, 40400, 'store not found')
  }

  const service = findActiveServiceById(db, serviceId)
  if (!service) {
    throw new AppError(404, 40400, 'service not found')
  }

  return db.transaction(() => {
    const now = new Date()
    reconcileWaitlist(db, now)
    const slots = listEnabledTimeSlots(db)
    const publicSlot = ({ held, ...slot }) => slot
    if (query.week === '1') {
      const { week, list } = weekAvailability(db, storeId, bookingDate, slots, now)
      return { store, service, week, list: list.map(publicSlot) }
    }
    const list = slotAvailability(db, storeId, bookingDate, slots, now).map(publicSlot)
    return { store, service, list }
  }).immediate()
}
