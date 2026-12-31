import { existsSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../src/config/env.js'
import { createDatabase } from '../src/db/index.js'
import { migrate } from '../src/db/migrate.js'
import { createApp } from '../src/app.js'
import { seed, initializeDemo } from '../src/db/seed.js'
import { createTestContext } from './helpers/createTestContext.js'

const expectedTables = [
  'addresses',
  'booking_requests',
  'booking_waitlist',
  'bookings',
  'care_completions',
  'care_plans',
  'cart_items',
  'categories',
  'coupon_campaigns',
  'favorites',
  'inbox',
  'member_prices',
  'order_items',
  'order_pickups',
  'order_requests',
  'orders',
  'pet_preferences',
  'pet_weights',
  'pets',
  'price_watches',
  'product_images',
  'product_returns',
  'product_search',
  'products',
  'restock_watches',
  'return_events',
  'reviews',
  'service_images',
  'services',
  'stock_movements',
  'store_slot_limits',
  'store_slot_revisions',
  'stores',
  'support_messages',
  'support_threads',
  'time_slots',
  'user_coupons',
  'user_identities',
  'user_sessions',
  'users',
  'wechat_oauth_states'
]

function getTableNames(db) {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((row) => row.name)
}

function getSeedSnapshot(db) {
  return {
    userIds: db.prepare('SELECT id FROM users ORDER BY id').all().map((row) => row.id),
    addressIds: db.prepare('SELECT id FROM addresses ORDER BY id').all().map((row) => row.id),
    petIds: db.prepare('SELECT id FROM pets ORDER BY id').all().map((row) => row.id),
    categoryCount: db.prepare('SELECT COUNT(*) AS count FROM categories').get().count,
    productIds: db.prepare('SELECT id FROM products ORDER BY id').all().map((row) => row.id),
    serviceIds: db.prepare('SELECT id FROM services ORDER BY id').all().map((row) => row.id),
    storeIds: db.prepare('SELECT id FROM stores ORDER BY id').all().map((row) => row.id),
    slotIds: db.prepare('SELECT id FROM time_slots ORDER BY id').all().map((row) => row.id),
    couponCampaignIds: db.prepare('SELECT id FROM coupon_campaigns ORDER BY id').all().map((row) => row.id),
    userCouponIds: db.prepare('SELECT id FROM user_coupons ORDER BY id').all().map((row) => row.id),
    cartItemCount: db.prepare('SELECT COUNT(*) AS count FROM cart_items').get().count,
    orderIds: db.prepare('SELECT id FROM orders ORDER BY id').all().map((row) => row.id),
    bookingIds: db.prepare('SELECT id FROM bookings ORDER BY id').all().map((row) => row.id)
  }
}

describe('database bootstrap', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()()
    }
  })

  it('migrates former service categories once without changing later staff choices', () => {
    const ctx = createTestContext()
    cleanups.push(() => ctx.cleanup())
    const db = createDatabase(ctx.dbPath)
    cleanups.push(() => db.close())
    migrate(db)
    seed(db)
    db.exec('DROP INDEX services_category; ALTER TABLE services DROP COLUMN category; ALTER TABLE services DROP COLUMN revision;')
    db.prepare("UPDATE services SET title = '店内日托' WHERE id = 's-004'").run()
    migrate(db)
    const categories = () => db.prepare('SELECT category FROM services ORDER BY id').pluck().all()
    expect(categories()).toEqual(['bath', 'beauty', 'health', 'boarding'])
    db.prepare("UPDATE services SET category = 'beauty', revision = 2 WHERE id = 's-003'").run()
    migrate(db)
    expect(categories()[2]).toBe('beauty')
    expect(db.prepare("SELECT revision FROM services WHERE id = 's-003'").pluck().get()).toBe(2)
  })

  it('creates all core tables with foreign keys enabled', () => {
    const ctx = createTestContext()
    cleanups.push(() => ctx.cleanup())

    const db = createDatabase(ctx.dbPath)
    cleanups.push(() => db.close())

    migrate(db)

    expect(existsSync(ctx.dbPath)).toBe(true)
    expect(ctx.dbPath).not.toBe(loadEnv().dbPath)
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
    expect(getTableNames(db)).toEqual(expectedTables)
  })

  it('seeds deterministic demo entities for all major business domains', () => {
    const ctx = createTestContext()
    cleanups.push(() => ctx.cleanup())

    const db = createDatabase(ctx.dbPath)
    cleanups.push(() => db.close())

    migrate(db)
    seed(db)

    expect(getSeedSnapshot(db)).toEqual({
      userIds: ['u_demo_001'],
      addressIds: ['addr_001'],
      petIds: ['pet_001', 'pet_002'],
      categoryCount: 8,
      productIds: [
        'p-001',
        'p-002',
        'p-003',
        'p-004',
        'p-005',
        'p-006',
        'p-007',
        'p-008',
        'p-009',
        'p-010',
        'p-011',
        'p-012',
        'p-013',
        'p-014'
      ],
      serviceIds: ['s-001', 's-002', 's-003', 's-004'],
      storeIds: ['store-1', 'store-2'],
      slotIds: ['t-1', 't-2', 't-3'],
      couponCampaignIds: ['coupon_cart_199_35'],
      userCouponIds: ['uc_demo_001'],
      cartItemCount: 2,
      orderIds: ['order_001'],
      bookingIds: ['booking_001']
    })
  })

  it('keeps the seeded dataset stable across repeated runs', () => {
    const ctx = createTestContext()
    cleanups.push(() => ctx.cleanup())

    const db = createDatabase(ctx.dbPath)
    cleanups.push(() => db.close())

    migrate(db)
    seed(db)
    const first = getSeedSnapshot(db)

    seed(db)
    const second = getSeedSnapshot(db)

    expect(second).toEqual(first)
  })
  it('keeps pre-login catalog records across restarts and requires explicit demo reset', () => {
    const ctx = createTestContext()
    try {
      const prod = createApp({ ...ctx, nodeEnv: 'production', demoLoginEnabled: false })
      const db = prod.locals.db
      expect(db.prepare('SELECT count(*) AS n FROM users').get().n).toBe(0)
      expect(db.prepare('SELECT count(*) AS n FROM coupon_campaigns').get().n).toBe(0)
      db.prepare(`INSERT INTO categories (id,name,slug,pet_type,sort_order,cover_url,is_enabled,created_at,updated_at)
        VALUES ('custom', '自有分类', 'a', 'cat', 1, '', 1, datetime('now'), datetime('now'))`).run()
      db.close()
      const reopened = createApp({ ...ctx, demoLoginEnabled: true }).locals.db
      try {
        expect(() => initializeDemo(reopened)).toThrow(/already contains data/)
        expect(reopened.prepare('SELECT id FROM categories').all()).toEqual([{ id: 'custom' }])
        initializeDemo(reopened, { reset: true })
        expect(reopened.prepare('SELECT id FROM users').get().id).toBe('u_demo_001')
      } finally { reopened.close() }
    } finally { ctx.cleanup() }
  })

})
