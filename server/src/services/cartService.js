import { randomUUID } from 'node:crypto'
import { AppError } from '../utils/appError.js'
import { requireString } from '../utils/validators.js'
import {
  createCartItem,
  deleteCartItem,
  deleteCartItemsByIds,
  findCartItemById,
  findCartItemByProductAndSpec,
  listCartItemsByUserId,
  updateCartItem
} from '../repositories/cartRepository.js'
import { findAnyProductById } from '../repositories/productRepository.js'

function now() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

function parseQuantity(value, fieldName = 'quantity') {
  const quantity = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new AppError(400, 40000, `${fieldName} must be a positive integer`)
  }

  return quantity
}

function toBoolean(value) {
  return value === true || value === 1 || value === '1'
}

function mapProduct(row) {
  if (!row) {
    return null
  }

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
    specs: JSON.parse(row.specs_json),
    stock_status: row.stock_status,
    badge: row.badge || null,
    cover_url: row.cover_url,
    status: row.status
  }
}

export function validChoice(product, key, label) {
  const groups = JSON.parse(product.specs_json)
  if (!groups.length) return key === '默认规格' && label === key
  const options = key.split('|')
  return options.length === groups.length && label === options.join(' · ') &&
    groups.every((group, index) => group.options.includes(options[index]))
}

function getValidity(product, row) {
  if (!product || product.status !== 'active') {
    return { isValid: false, invalidReason: '商品已下架' }
  }

  if (product.stock_status === 'soldOut' || product.stock <= 0) {
    return { isValid: false, invalidReason: '商品已售罄' }
  }

  if (!validChoice(product, row.spec_key, row.spec_label)) {
    return { isValid: false, invalidReason: '原规格已更新，请重新选择' }
  }
  return { isValid: true, invalidReason: '' }
}

function hydrateCartItem(row, product) {
  const validity = getValidity(product, row)

  return {
    id: row.cart_id ?? row.id,
    productId: row.product_id,
    specKey: row.spec_key,
    specLabel: row.spec_label,
    quantity: row.quantity,
    selected: Boolean(row.selected),
    isValid: validity.isValid,
    invalidReason: validity.invalidReason,
    canChangeSpec: product?.status === 'active' && product.stock_status !== 'soldOut' && product.stock > 0 &&
      (!validity.isValid || JSON.parse(product.specs_json).some(group => group.options.length > 1)),
    product: mapProduct(product)
  }
}

function summarizeCart(list) {
  const validSelectedItems = list.filter((item) => item.isValid && item.selected)

  return {
    selectedCount: validSelectedItems.reduce((sum, item) => sum + item.quantity, 0),
    invalidCount: list.filter((item) => !item.isValid).length,
    totalAmount: validSelectedItems.reduce((sum, item) => {
      const unitPrice = item.product?.member_price ?? item.product?.price ?? 0
      return sum + item.quantity * unitPrice
    }, 0)
  }
}

function ensureAddableProduct(product) {
  if (!product || product.status !== 'active') {
    throw new AppError(404, 40400, 'product not found')
  }

  if (product.stock_status === 'soldOut' || product.stock <= 0) {
    throw new AppError(409, 40900, 'product is sold out')
  }
}

export function getCart(db, userId) {
  const list = listCartItemsByUserId(db, userId).map((row) => hydrateCartItem(row, row))

  return {
    list,
    summary: summarizeCart(list)
  }
}

export function addCartItemForUser(db, userId, payload) {
  const productId = requireString(payload.product_id, 'product_id')
  const specKey = requireString(payload.spec_key, 'spec_key')
  const specLabel = requireString(payload.spec_label, 'spec_label')
  const quantity = parseQuantity(payload.quantity)
  const transaction = db.transaction(() => {
    const product = findAnyProductById(db, productId)
    ensureAddableProduct(product)
    if (!validChoice(product, specKey, specLabel)) throw new AppError(409, 40900, '商品规格已更新，请重新选择')
    const existingItem = findCartItemByProductAndSpec(db, userId, productId, specKey)
    const timestamp = now()

    if (quantity + (existingItem?.quantity || 0) > product.stock) {
      throw new AppError(409, 40900, '含购物车已有数量后超出库存，请前往购物车调整')
    }

    if (existingItem) {
      updateCartItem(db, {
        id: existingItem.id,
        user_id: userId,
        quantity: existingItem.quantity + quantity,
        selected: 1,
        updated_at: timestamp
      })

      return findCartItemById(db, userId, existingItem.id)
    }

    const record = {
      id: `ci_${randomUUID().slice(0, 8)}`,
      user_id: userId,
      product_id: productId,
      spec_key: specKey,
      spec_label: specLabel,
      quantity,
      selected: 1,
      created_at: timestamp,
      updated_at: timestamp
    }

    createCartItem(db, record)
    return record
  })

  return hydrateCartItem(transaction.immediate(), findAnyProductById(db, productId))
}

const cartConflict = () => new AppError(409, 40900, '购物车已变化，请刷新后重试')

function matches(row, expected) {
  return row && row.id === expected?.id && row.quantity === expected.quantity &&
    Boolean(row.selected) === expected.selected && row.spec_key === expected.spec_key
}

function checkedLine(db, userId, itemId, expected) {
  const row = findCartItemById(db, userId, itemId)
  if (!row) {
    if (expected !== undefined) throw cartConflict()
    throw new AppError(404, 40400, 'cart item not found')
  }
  if (expected !== undefined && !matches(row, expected)) throw cartConflict()
  return row
}

export function updateCartItemForUser(db, userId, itemId, payload = {}) {
  return db.transaction(() => {
    const row = checkedLine(db, userId, itemId, payload.expected)
    const quantity = payload.quantity == null ? row.quantity : parseQuantity(payload.quantity)
    const selected = payload.selected == null ? Boolean(row.selected) : toBoolean(payload.selected)
    const product = findAnyProductById(db, row.product_id)
    // A reduced stock level must not prevent deselecting an old line.
    if (quantity !== row.quantity) {
      ensureAddableProduct(product)
      if (quantity > product.stock) throw new AppError(409, 40900, '数量超出库存，请刷新后调整')
    }
    updateCartItem(db, { id: itemId, user_id: userId, quantity, selected: Number(selected), updated_at: now() })
    return hydrateCartItem(findCartItemById(db, userId, itemId), product)
  }).immediate()
}

export function deleteCartItemForUser(db, userId, itemId, payload = {}) {
  return db.transaction(() => {
    checkedLine(db, userId, itemId, payload.expected)
    deleteCartItem(db, userId, itemId)
    return { id: itemId }
  }).immediate()
}

function verifySet(rows, expected) {
  if (!Array.isArray(expected) || expected.length !== rows.length) throw cartConflict()
  const byId = new Map(expected.map(item => [item?.id, item]))
  if (rows.some(row => !matches({ ...row, spec_key: row.specKey }, byId.get(row.id)))) throw cartConflict()
}

export function clearInvalidCartItemsForUser(db, userId, payload = {}) {
  return db.transaction(() => {
    const invalid = getCart(db, userId).list.filter(item => !item.isValid)
    if (payload.expected !== undefined) verifySet(invalid, payload.expected)
    deleteCartItemsByIds(db, userId, invalid.map(row => row.id))
    return { removedCount: invalid.length }
  }).immediate()
}

export function selectCart(db, userId, payload = {}) {
  if (typeof payload.selected !== 'boolean') throw new AppError(400, 40000, '请指定勾选状态')
  return db.transaction(() => {
    const valid = getCart(db, userId).list.filter(row => row.isValid)
    verifySet(valid, payload.expected)
    const stamp = now()
    const update = db.prepare('UPDATE cart_items SET selected=?, updated_at=? WHERE user_id=? AND id=?')
    for (const row of valid) {
      if (row.selected !== payload.selected) update.run(Number(payload.selected), stamp, userId, row.id)
    }
    return getCart(db, userId)
  }).immediate()
}

export function replaceCartChoice(db, userId, itemId, payload = {}) {
  const quantity = parseQuantity(payload.quantity)
  const specKey = requireString(payload.spec_key, 'spec_key')
  const specLabel = requireString(payload.spec_label, 'spec_label')
  return db.transaction(() => {
    if (!payload.expected) throw cartConflict()
    const row = checkedLine(db, userId, itemId, payload.expected)
    const product = findAnyProductById(db, row.product_id)
    ensureAddableProduct(product)
    if (!validChoice(product, specKey, specLabel)) throw new AppError(409, 40900, '规格已变化，请刷新购物车')
    const target = specKey === row.spec_key ? null : findCartItemByProductAndSpec(db, userId, row.product_id, specKey)
    if (target ? !matches(target, payload.merge) : payload.merge !== null) throw cartConflict()
    const total = quantity + (target?.quantity ?? 0)
    if (!Number.isSafeInteger(total) || total > product.stock) {
      throw new AppError(409, 40900, '合计数量超出库存，请重新调整')
    }
    // Fresh line identity invalidates older checkout snapshots even when price
    // and quantity stay the same across a change of flavour or size.
    deleteCartItem(db, userId, itemId)
    if (target) deleteCartItem(db, userId, target.id)
    createCartItem(db, {
      id: 'ci_' + randomUUID(), user_id: userId, product_id: row.product_id,
      spec_key: specKey, spec_label: specLabel, quantity: total,
      selected: Number(Boolean(row.selected || target?.selected)), created_at: row.created_at, updated_at: now()
    })
    return getCart(db, userId)
  }).immediate()
}
