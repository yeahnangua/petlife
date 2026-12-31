import { parsePagination, formatPagination } from '../utils/pagination.js'
import { legacyCategory, serviceCategories } from '../utils/serviceCategory.js'
import { recordMovement } from './inventory.js'
import { isLowStock } from '../utils/inventory.js'
import { checkStoreChange } from './storePickup.js'
import { reconcileCatalogWaitlist, reconcileWaitlist, verifyWaitlistReview } from './bookingWaitlist.js'
import { randomUUID } from 'node:crypto'
import { AppError } from '../utils/appError.js'
import {
  createCategory,
  deleteCategory,
  findCategoryById,
  listCategories,
  updateCategory
} from '../repositories/categoryRepository.js'
import {
  countBookingsByServiceId,
  countBookingsByStoreId,
  countBookingsByTimeSlotId,
  findCapacityConflict,
  hasWaitlistAtStore,
  hasWaitlistAtTimeSlot,
  hasWaitlistForService
} from '../repositories/bookingRepository.js'
import {
  countActiveProductsByCategoryId,
  countProductsByCategoryId,
  createProduct,
  deleteProduct,
  findAnyProductById,
  hasProductHistory,
  countAdminProducts,
  listAllProducts,
  listProductImages,
  replaceProductImages,
  updateProduct,
  updateProductStatus
} from '../repositories/productRepository.js'
import {
  createService,
  deleteService,
  findServiceById,
  countAdminServices,
  listAllServices,
  listServiceImages,
  replaceServiceImages,
  updateService,
  updateServiceStatus
} from '../repositories/serviceRepository.js'
import {
  createStore,
  deleteStore,
  findStoreById,
  listStores,
  updateStore,
  updateStoreStatus
} from '../repositories/storeRepository.js'
import {
  createTimeSlot,
  deleteTimeSlot,
  findTimeSlotById,
  listTimeSlots,
  updateTimeSlot,
  updateTimeSlotEnabled
} from '../repositories/timeSlotRepository.js'
import { requireEnum, requireString, requireStringArray } from '../utils/validators.js'

function now() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

function toBoolean(value) {
  return value === true || value === 1 || value === '1'
}

function requireInteger(value, fieldName, { min = 0 } = {}) {
  const parsed = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (!Number.isSafeInteger(parsed) || parsed < min) {
    throw new AppError(400, 40000, `${fieldName} must be an integer >= ${min}`)
  }

  return parsed
}

function requireTime(value, fieldName) {
  const time = requireString(value, fieldName)
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new AppError(400, 40000, `${fieldName} must use HH:MM`)
  }

  return time
}

function requireObjectArray(value, fieldName) {
  if (!Array.isArray(value)) {
    throw new AppError(400, 40000, `${fieldName} must be an array`)
  }

  return value
}

function requireSpecArray(value, fieldName) {
  const groups = new Set()
  return requireObjectArray(value, fieldName).map((item) => {
    if (typeof item !== 'object' || item == null) {
      throw new AppError(400, 40000, `${fieldName} must contain objects`)
    }

    const group = requireString(item.group, fieldName + '.group')
    const options = requireStringArray(item.options, fieldName + '.options')
    if (groups.has(group) || !options.length || new Set(options).size !== options.length ||
        options.some(option => option.includes('|') || option.includes(' · '))) {
      throw new AppError(400, 40000, '规格组名不能重复，选项须非空且唯一，不能含有分隔符 | 或「 · 」')
    }
    groups.add(group)
    return { group, options }
  })
}

function parseJsonArray(value) {
  if (!value) {
    return []
  }

  return JSON.parse(value)
}

function mapCategory(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    pet_type: row.pet_type,
    sort_order: row.sort_order,
    cover_url: row.cover_url,
    is_enabled: Boolean(row.is_enabled),
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

function mapProduct(db, row) {
  return {
    id: row.id,
    category_id: row.category_id,
    category_slug: row.category_slug,
    title: row.title,
    subtitle: row.subtitle,
    pet_type: row.pet_type,
    price: row.price,
    member_price: row.member_price,
    original_price: row.original_price,
    stock: row.stock,
    revision: row.revision,
    low_stock: isLowStock(row),
    waiting_count: row.waiting_count ?? 0,
    stock_status: row.stock_status,
    badge: row.badge || '',
    tags: parseJsonArray(row.tags_json),
    specs: parseJsonArray(row.specs_json),
    summary: parseJsonArray(row.summary_json),
    suitable_text: row.suitable_text,
    cover_url: row.cover_url,
    status: row.status,
    rating: row.rating,
    review_count: row.review_count,
    sold_count: row.sold_count,
    image_urls: row.image_urls_json ? parseJsonArray(row.image_urls_json)
      : listProductImages(db, row.id).map((image) => image.image_url),
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

function mapService(db, row) {
  return {
    category: row.category,
    revision: row.revision,
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    pet_type: row.pet_type,
    price: row.price,
    member_price: row.member_price,
    original_price: row.original_price,
    duration_minutes: row.duration_minutes,
    badge: row.badge || '',
    highlights: parseJsonArray(row.highlights_json),
    summary: parseJsonArray(row.summary_json),
    notice: parseJsonArray(row.notice_json),
    cover_url: row.cover_url,
    status: row.status,
    rating: row.rating,
    review_count: row.review_count,
    image_urls: row.image_urls_json ? parseJsonArray(row.image_urls_json)
      : listServiceImages(db, row.id).map((image) => image.image_url),
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

function mapStore(row) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    address: row.address,
    business_hours: row.business_hours,
    pickup_enabled: Boolean(row.pickup_enabled),
    revision: row.revision ?? 0,
    cover_url: row.cover_url,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

function mapTimeSlot(row) {
  return {
    id: row.id,
    revision: row.revision ?? 0,
    label: row.label,
    start_time: row.start_time,
    end_time: row.end_time,
    capacity: row.capacity,
    sort_order: row.sort_order,
    is_enabled: Boolean(row.is_enabled),
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

function validateCategoryPayload(payload) {
  return {
    name: requireString(payload.name, 'name'),
    slug: requireString(payload.slug, 'slug'),
    pet_type: requireEnum(payload.pet_type, ['cat', 'dog', 'all'], 'pet_type'),
    sort_order: requireInteger(payload.sort_order, 'sort_order', { min: 0 }),
    cover_url: requireString(payload.cover_url, 'cover_url'),
    is_enabled: toBoolean(payload.is_enabled)
  }
}

function validateProductPayload(payload) {
  return {
    category_id: requireString(payload.category_id, 'category_id'),
    title: requireString(payload.title, 'title'),
    subtitle: requireString(payload.subtitle, 'subtitle'),
    pet_type: requireEnum(payload.pet_type, ['cat', 'dog', 'all'], 'pet_type'),
    price: requireInteger(payload.price, 'price', { min: 0 }),
    member_price: requireInteger(payload.member_price, 'member_price', { min: 0 }),
    original_price: requireInteger(payload.original_price, 'original_price', { min: 0 }),
    stock: requireInteger(payload.stock, 'stock', { min: 0 }),
    stock_status: requireEnum(payload.stock_status, ['inStock', 'soldOut'], 'stock_status'),
    badge: typeof payload.badge === 'string' ? payload.badge.trim() : '',
    tags: requireStringArray(payload.tags ?? [], 'tags'),
    specs: requireSpecArray(payload.specs ?? [], 'specs'),
    summary: requireStringArray(payload.summary ?? [], 'summary'),
    suitable_text: requireString(payload.suitable_text, 'suitable_text'),
    cover_url: requireString(payload.cover_url, 'cover_url'),
    status: requireEnum(payload.status, ['active', 'inactive'], 'status'),
    image_urls: requireStringArray(payload.image_urls ?? [], 'image_urls')
  }
}

function validateServicePayload(payload) {
  return {
    category: payload.category == null ? undefined : requireEnum(payload.category, serviceCategories, 'category'),
    title: requireString(payload.title, 'title'),
    subtitle: requireString(payload.subtitle, 'subtitle'),
    pet_type: requireEnum(payload.pet_type, ['cat', 'dog', 'all'], 'pet_type'),
    price: requireInteger(payload.price, 'price', { min: 0 }),
    member_price: requireInteger(payload.member_price, 'member_price', { min: 0 }),
    original_price: requireInteger(payload.original_price, 'original_price', { min: 0 }),
    duration_minutes: requireInteger(payload.duration_minutes, 'duration_minutes', { min: 1 }),
    badge: typeof payload.badge === 'string' ? payload.badge.trim() : '',
    highlights: requireStringArray(payload.highlights ?? [], 'highlights'),
    summary: requireStringArray(payload.summary ?? [], 'summary'),
    notice: requireStringArray(payload.notice ?? [], 'notice'),
    cover_url: requireString(payload.cover_url, 'cover_url'),
    status: requireEnum(payload.status, ['active', 'inactive'], 'status'),
    image_urls: requireStringArray(payload.image_urls ?? [], 'image_urls')
  }
}

function validateStorePayload(payload, current) {
  if (payload.pickup_enabled !== undefined && typeof payload.pickup_enabled !== 'boolean') {
    throw new AppError(400, 40000, '请选择是否开通自提')
  }
  return {
    pickup_enabled: Number(payload.pickup_enabled ?? current?.pickup_enabled ?? false),
    name: requireString(payload.name, 'name'),
    phone: requireString(payload.phone, 'phone'),
    address: requireString(payload.address, 'address'),
    business_hours: requireString(payload.business_hours, 'business_hours'),
    cover_url: requireString(payload.cover_url, 'cover_url'),
    status: requireEnum(payload.status, ['active', 'inactive'], 'status')
  }
}

function validateTimeSlotPayload(payload) {
  const start = requireTime(payload.start_time, 'start_time')
  const end = requireTime(payload.end_time, 'end_time')
  if (end <= start) throw new AppError(400, 40000, '结束时间必须晚于开始时间')
  return {
    label: requireString(payload.label, 'label'),
    start_time: start,
    end_time: end,
    capacity: requireInteger(payload.capacity, 'capacity', { min: 1 }),
    sort_order: requireInteger(payload.sort_order, 'sort_order', { min: 0 }),
    is_enabled: toBoolean(payload.is_enabled)
  }
}

function ensureCategoryExists(db, categoryId) {
  const category = findCategoryById(db, categoryId)
  if (!category) {
    throw new AppError(404, 40400, 'category not found')
  }

  return category
}

function ensureProductExists(db, productId) {
  const product = findAnyProductById(db, productId)
  if (!product) {
    throw new AppError(404, 40400, 'product not found')
  }

  return product
}

function ensureServiceExists(db, serviceId) {
  const service = findServiceById(db, serviceId)
  if (!service) {
    throw new AppError(404, 40400, 'service not found')
  }

  return service
}

function ensureStoreExists(db, storeId) {
  const store = findStoreById(db, storeId)
  if (!store) {
    throw new AppError(404, 40400, 'store not found')
  }

  return store
}

function ensureTimeSlotExists(db, slotId) {
  const slot = findTimeSlotById(db, slotId)
  if (!slot) {
    throw new AppError(404, 40400, 'time slot not found')
  }

  return slot
}

export function getAdminCategories(db) {
  return listCategories(db).map(mapCategory)
}

export function createAdminCategory(db, payload) {
  const category = validateCategoryPayload(payload)
  const timestamp = now()
  const record = {
    id: `cat_${randomUUID().slice(0, 8)}`,
    ...category,
    is_enabled: category.is_enabled ? 1 : 0,
    created_at: timestamp,
    updated_at: timestamp
  }

  createCategory(db, record)
  return mapCategory(record)
}

export function updateAdminCategory(db, categoryId, payload) {
  const currentCategory = findCategoryById(db, categoryId)
  if (!currentCategory) {
    throw new AppError(404, 40400, 'category not found')
  }

  const category = validateCategoryPayload(payload)
  const record = {
    id: categoryId,
    ...category,
    is_enabled: category.is_enabled ? 1 : 0,
    updated_at: now()
  }

  updateCategory(db, record)
  return mapCategory({
    ...currentCategory,
    ...record
  })
}

export function deleteAdminCategory(db, categoryId) {
  const category = findCategoryById(db, categoryId)
  if (!category) {
    throw new AppError(404, 40400, 'category not found')
  }

  const activeProductCount = countActiveProductsByCategoryId(db, categoryId)
  if (activeProductCount > 0) {
    throw new AppError(409, 40900, 'category has active products')
  }

  if (countProductsByCategoryId(db, categoryId) > 0) {
    throw new AppError(409, 40900, 'category has related products')
  }

  deleteCategory(db, categoryId)
  return { id: categoryId }
}

function catalogPage(db, query, filters, count, list, map) {
  for (const field of ['keyword', 'id', 'categoryId']) {
    if (query[field] == null) continue
    if (typeof query[field] !== 'string' || query[field].length > 100) {
      throw new AppError(400, 40000, '查询条件须为 100 字以内的文本')
    }
    filters[field] = query[field].trim()
  }
  if (query.status) filters.status = requireEnum(query.status, ['active', 'inactive'], 'status')
  // Older clients expect the complete directory when they omit both parameters.
  if (query.page == null && query.pageSize == null) {
    return { list: list(db, filters).map(row => map(db, row)) }
  }
  const pagination = parsePagination(query)
  return db.transaction(() => {
    const total = count(db, filters)
    return {
      list: list(db, filters, pagination).map(row => map(db, row)),
      pagination: formatPagination(pagination.page, pagination.pageSize, total)
    }
  })()
}

export function getAdminProducts(db, query = {}) {
  const stock = query.stock && requireEnum(query.stock, ['soldOut', 'low', 'waiting'], 'stock')
  return catalogPage(db, query, { stock }, countAdminProducts, listAllProducts, mapProduct)
}

export function createAdminProduct(db, payload) {
  const product = validateProductPayload(payload)
  ensureCategoryExists(db, product.category_id)
  const timestamp = now()
  const transaction = db.transaction(() => {
    const record = {
      id: `p_${randomUUID().slice(0, 8)}`,
      ...product,
      tags_json: JSON.stringify(product.tags),
      specs_json: JSON.stringify(product.specs),
      summary_json: JSON.stringify(product.summary),
      rating: 0,
      review_count: 0,
      sold_count: 0,
      created_at: timestamp,
      updated_at: timestamp
    }

    createProduct(db, record)
    recordMovement(db, { id: record.id, stock: 0 }, record.stock, 'initial')
    replaceProductImages(db, record.id, product.image_urls)
    return record.id
  })

  return mapProduct(db, ensureProductExists(db, transaction()))
}

export function updateAdminProduct(db, productId, payload) {
  const product = validateProductPayload(payload)
  const revision = requireInteger(payload.revision, 'revision')
  const transaction = db.transaction(() => {
    const existing = ensureProductExists(db, productId)
    if (existing.revision !== revision) {
      throw new AppError(409, 40901, '商品资料或库存已变动，未覆盖最新数据。请重新载入后核对再保存。')
    }
    ensureCategoryExists(db, product.category_id)
    updateProduct(db, {
      id: productId,
      ...product,
      tags_json: JSON.stringify(product.tags),
      specs_json: JSON.stringify(product.specs),
      summary_json: JSON.stringify(product.summary),
      updated_at: now()
    })
    recordMovement(db, existing, product.stock, 'edit')
    replaceProductImages(db, productId, product.image_urls)
  })

  transaction.immediate()

  return mapProduct(db, ensureProductExists(db, productId))
}

function verifyRemoval(row, revision) {
  // Legacy callers do not send a revision. The console always sends the revision it showed.
  if (revision !== undefined && requireInteger(revision, 'revision') !== row.revision) {
    throw new AppError(409, 40901, '资料已变动，本次未删除或下架。请核对最新内容后再操作。')
  }
}

export function deleteAdminProduct(db, productId, revision) {
  return db.transaction(() => {
    const product = ensureProductExists(db, productId)
    verifyRemoval(product, revision)
    if (hasProductHistory(db, productId)) {
      if (product.status !== 'inactive') {
        updateProductStatus(db, { id: productId, status: 'inactive', updated_at: now() })
      }
      return mapProduct(db, ensureProductExists(db, productId))
    }
    deleteProduct(db, productId)
    return { id: productId }
  }).immediate()
}

export function getAdminServices(db, query = {}) {
  const category = query.category && requireEnum(query.category, serviceCategories, 'category')
  return catalogPage(db, query, { category }, countAdminServices, listAllServices, mapService)
}

export function createAdminService(db, payload) {
  const service = validateServicePayload(payload)
  service.category ??= legacyCategory(service)
  const timestamp = now()
  const transaction = db.transaction(() => {
    const record = {
      id: `s_${randomUUID().slice(0, 8)}`,
      ...service,
      highlights_json: JSON.stringify(service.highlights),
      summary_json: JSON.stringify(service.summary),
      notice_json: JSON.stringify(service.notice),
      rating: 0,
      review_count: 0,
      created_at: timestamp,
      updated_at: timestamp
    }

    createService(db, record)
    replaceServiceImages(db, record.id, service.image_urls)
    return record.id
  })

  return mapService(db, ensureServiceExists(db, transaction()))
}

export function updateAdminService(db, serviceId, payload) {
  const service = validateServicePayload(payload)
  const revision = requireInteger(payload.revision, 'revision')
  const transaction = db.transaction(() => {
    const existing = ensureServiceExists(db, serviceId)
    if (revision !== existing.revision) {
      throw new AppError(409, 40901, '服务资料已变动，请重新载入后核对再保存。')
    }
    service.category ??= existing.category
    updateService(db, {
      id: serviceId,
      ...service,
      highlights_json: JSON.stringify(service.highlights),
      summary_json: JSON.stringify(service.summary),
      notice_json: JSON.stringify(service.notice),
      updated_at: now()
    })
    replaceServiceImages(db, serviceId, service.image_urls)
    if (existing.status === 'active' && service.status === 'inactive') {
      verifyWaitlistReview(payload.waitlist_review, reconcileCatalogWaitlist(db, 'service', existing))
    }
  })

  transaction.immediate()

  return mapService(db, ensureServiceExists(db, serviceId))
}

export function deleteAdminService(db, serviceId, revision, review) {
  return db.transaction(() => {
    const service = ensureServiceExists(db, serviceId)
    verifyRemoval(service, revision)
    if (countBookingsByServiceId(db, serviceId) > 0 || hasWaitlistForService(db, serviceId)) {
      if (service.status !== 'inactive') {
        updateServiceStatus(db, { id: serviceId, status: 'inactive', updated_at: now() })
        verifyWaitlistReview(review, reconcileCatalogWaitlist(db, 'service', service))
      }
      return mapService(db, ensureServiceExists(db, serviceId))
    }
    deleteService(db, serviceId)
    return { id: serviceId }
  }).immediate()
}

export function getAdminStores(db) {
  return listStores(db).map(mapStore)
}

export function createAdminStore(db, payload) {
  const store = validateStorePayload(payload)
  const timestamp = now()
  const record = {
    id: `store_${randomUUID().slice(0, 8)}`,
    ...store,
    created_at: timestamp,
    updated_at: timestamp
  }

  createStore(db, record)
  return mapStore(record)
}

export function updateAdminStore(db, storeId, payload) {
  return db.transaction(() => {
    const current = ensureStoreExists(db, storeId)
    if (payload.revision !== undefined && payload.revision !== current.revision) {
      throw new AppError(409, 40912, '门店资料已更新，请刷新列表后重新编辑')
    }
    const store = validateStorePayload(payload, current)
    checkStoreChange(db, current, store)
    updateStore(db, { id: storeId, ...store, updated_at: now() })
    if (current.status === 'active' && store.status === 'inactive') {
      verifyWaitlistReview(payload.waitlist_review, reconcileCatalogWaitlist(db, 'store', current))
    }
    return mapStore(ensureStoreExists(db, storeId))
  }).immediate()
}

export function deleteAdminStore(db, storeId, revision, review) {
  return db.transaction(() => {
    const current = ensureStoreExists(db, storeId)
    verifyRemoval(current, revision)
    checkStoreChange(db, current)
    if (countBookingsByStoreId(db, storeId) > 0 || hasWaitlistAtStore(db, storeId) || db.prepare('SELECT 1 FROM order_pickups WHERE store_id=? LIMIT 1').get(storeId)) {
      updateStoreStatus(db, { id: storeId, status: 'inactive', updated_at: now() })
      verifyWaitlistReview(review, reconcileCatalogWaitlist(db, 'store', current))
      return mapStore(ensureStoreExists(db, storeId))
    }
    deleteStore(db, storeId)
    return { id: storeId }
  }).immediate()
}

export function getAdminTimeSlots(db) {
  return listTimeSlots(db).map(mapTimeSlot)
}

export function createAdminTimeSlot(db, payload) {
  const slot = validateTimeSlotPayload(payload)
  const timestamp = now()
  const record = {
    id: `ts_${randomUUID().slice(0, 8)}`,
    ...slot,
    is_enabled: slot.is_enabled ? 1 : 0,
    created_at: timestamp,
    updated_at: timestamp
  }

  createTimeSlot(db, record)
  return mapTimeSlot(record)
}

export function updateAdminTimeSlot(db, slotId, payload) {
  const slot = validateTimeSlotPayload(payload)
  return db.transaction(() => {
    const current = ensureTimeSlotExists(db, slotId)
    if (payload.revision !== undefined && requireInteger(payload.revision, 'revision') !== current.revision) {
      throw new AppError(409, 40912, '时段已被其他人修改，请重新载入并核对最新设置。')
    }
    const record = { id: slotId, ...slot, is_enabled: slot.is_enabled ? 1 : 0, updated_at: now() }
    updateTimeSlot(db, record)
    // Apply each cutoff and capacity change before another edit can supersede it.
    const at = new Date()
    let impact
    if (current.start_time !== record.start_time || current.is_enabled !== record.is_enabled ||
        (record.is_enabled && record.capacity > current.capacity)) {
      impact = reconcileCatalogWaitlist(db, 'slot', current, record, at)
    } else if (current.capacity !== record.capacity) {
      reconcileWaitlist(db, at)
    }
    if (record.capacity < current.capacity) {
      const conflict = findCapacityConflict(db, record, at)
      if (conflict) {
        const { name, booking_date, total, held } = conflict
        throw new AppError(409, 40900, `${name} · ${booking_date} ${record.start_time} 已约 ${total - held} 位，` +
          `候补保留 ${held} 位，默认容量至少为 ${total} 位。`)
      }
    }
    if (impact) verifyWaitlistReview(payload.waitlist_review, impact)
    return mapTimeSlot(ensureTimeSlotExists(db, slotId))
  }).immediate()
}

export function deleteAdminTimeSlot(db, slotId, revision, review) {
  return db.transaction(() => {
    const current = ensureTimeSlotExists(db, slotId)
    verifyRemoval(current, revision)
    if (countBookingsByTimeSlotId(db, slotId) > 0 || hasWaitlistAtTimeSlot(db, slotId)) {
      updateTimeSlotEnabled(db, { id: slotId, is_enabled: 0, updated_at: now() })
      verifyWaitlistReview(review, reconcileCatalogWaitlist(db, 'slot', current))
      return mapTimeSlot(ensureTimeSlotExists(db, slotId))
    }

    deleteTimeSlot(db, slotId)
    return { id: slotId }
  }).immediate()
}
