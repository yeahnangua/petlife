import { parsePositiveInt, parsePagination, formatPagination } from '../utils/pagination.js'
import { serviceCategories } from '../utils/serviceCategory.js'
import { slotAvailability, weekAvailability } from './storeSchedule.js'
import { AppError } from '../utils/appError.js'
import { listEnabledCategories, resolveCategory } from '../repositories/categoryRepository.js'
import {
  countProducts,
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

function mapProduct(row) {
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
  const categories = query.facets === '1' ? productFacets(db, filters) : null
  let total
  if (!categories) total = countProducts(db, filters)
  else if (filters.categoryId) total = categories.find(row => row.id === filters.categoryId)?.count ?? 0
  else total = categories.reduce((sum, row) => sum + row.count, 0)
  const list = listProducts(db, filters, pagination).map(mapProduct)

  return {
    list,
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

  const slots = listEnabledTimeSlots(db)
  if (query.week === '1') {
    return { store, service, ...weekAvailability(db, storeId, bookingDate, slots) }
  }
  const list = slotAvailability(db, storeId, bookingDate, slots)

  return {
    store,
    service,
    list
  }
}
