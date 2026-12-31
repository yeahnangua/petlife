import { storeDay } from './helpers/dates.js'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { listActiveProductsByIds, listActiveProductsForAi } from '../src/repositories/productRepository.js'
import { createApp } from '../src/app.js'
import { createDatabase } from '../src/db/index.js'
import { migrate } from '../src/db/migrate.js'
import { seed } from '../src/db/seed.js'
import { createTestContext } from './helpers/createTestContext.js'
import { getStoreDateTime } from '../src/utils/storeTime.js'

function createSeededApp(cleanups) {
  const ctx = createTestContext()
  cleanups.push(() => ctx.cleanup())

  const db = createDatabase(ctx.dbPath)
  cleanups.push(() => db.close())

  migrate(db)
  seed(db)

  const app = createApp({
    adminKey: ctx.adminKey,
    dbPath: ctx.dbPath,
    uploadDir: ctx.uploadDir,
    database: db
  })

  return { app, ctx, db }
}

describe('public catalog apis', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()()
    }
  })

  it('scans in-stock image candidates past 100 without skipping after an earlier sale', async () => {
    const { app, db } = createSeededApp(cleanups)
    const url = '/api/public/visual-search/catalog'
    const template = db.prepare("SELECT * FROM products WHERE id = 'p-001'").get()
    db.exec("UPDATE products SET stock=0")
    const insert = db.prepare('INSERT INTO products VALUES (' + Object.keys(template).map(key => '@' + key).join(',') + ')')
    for (let i = 0; i < 102; i++) insert.run({ ...template, id: 'item-' + (100 + i) })
    db.exec("UPDATE products SET status='inactive' WHERE id='item-100'")
    const first = (await request(app).get(url).expect('Cache-Control', 'public, no-cache').expect(200)).body.data
    expect(first.list).toHaveLength(100)
    expect(first).toMatchObject({ total: 101, next: 'item-200' })
    expect(first.list[0]).toMatchObject({ id: 'item-101', tags: expect.any(Array), cover_url: template.cover_url })
    expect(first.list[0]).not.toHaveProperty('specs')
    expect((await request(app).get(url + '?sample=1')).body.data.list).toHaveLength(1)
    db.exec("UPDATE products SET stock=0 WHERE id='item-111'")
    const last = (await request(app).get(url).query({ after: first.next }).expect(200)).body.data
    expect(last.list.map(item => item.id)).toEqual(['item-201'])
    expect(last.next).toBeNull()
    await request(app).get(url + '?after=a&after=b').expect(400)
  })

  it('returns only enabled categories', async () => {
    const { app, db } = createSeededApp(cleanups)
    db.prepare('UPDATE categories SET is_enabled = 0 WHERE id = ?').run('all-clean')

    const response = await request(app).get('/api/public/categories')

    expect(response.status).toBe(200)
    expect(response.body.data.list.map((item) => item.id)).toEqual([
      'cat-food',
      'cat-snack',
      'cat-litter',
      'all-toy',
      'all-travel',
      'all-care',
      'all-home'
    ])
  })

  it('uses the full result set for sibling counts and chooses a relevant, available cover', async () => {
    const { app, db } = createSeededApp(cleanups)
    const products = query => request(app).get('/api/public/products').query({ facets: '1', ...query })
      .expect(200).then(res => res.body.data)
    const dog = await products({ categoryId: 'food', petType: 'dog', pageSize: 1 })
    expect(dog).toMatchObject({ categoryId: 'cat-food', categoryName: '主粮', pagination: { total: 1 } })
    expect(dog.list[0].id).toBe('p-005')
    expect(dog.categories.find(c => c.slug === 'food')).toMatchObject({ count: 1, cover_url: '/images/products/dog-food.svg' })
    expect(dog.categories.find(c => c.slug === 'travel')).toMatchObject({ count: 2, cover_url: '/images/products/harness.svg' })
    expect(dog.categories.some(c => c.slug === 'litter')).toBe(false)
    const toys = await products({ categoryId: 'all-toy', pageSize: 1, page: 2 })
    expect(toys.pagination.total).toBe(3)
    expect(toys.categories.reduce((sum, row) => sum + row.count, 0)).toBe(14)
    const neutral = await products({ petType: 'all', available: '1', minPrice: 68, maxPrice: 118 })
    expect(neutral.list.every(item => item.pet_type === 'all')).toBe(true)
    expect(neutral.categories.map(c => [c.slug, c.count])).toEqual([['clean', 2], ['care', 1]])
    const mismatch = await products({ categoryId: 'food', keyword: '鸡肉', maxPrice: 52 })
    expect(mismatch).toMatchObject({ categoryName: '主粮', list: [], pagination: { total: 0 } })
    expect(mismatch.categories.map(c => c.slug)).toEqual(['snack'])
    const missing = await products({ categoryId: 'unknown' })
    expect(missing).toMatchObject({ categoryName: '', list: [], pagination: { total: 0 } })
    db.exec("UPDATE categories SET is_enabled=0 WHERE slug='food'")
    const hidden = await products({ categoryId: 'cat-food' })
    expect(hidden.categories.some(c => c.slug === 'food')).toBe(false)
    expect(hidden.list).toEqual([])
    expect(listActiveProductsForAi(db).some(item => item.id === 'p-005')).toBe(false)
    expect(listActiveProductsByIds(db, ['p-005'], { discoverable: true })).toEqual([])
    // A hidden category does not retire an item a shopper saved earlier.
    expect(listActiveProductsByIds(db, ['p-005'])).toHaveLength(1)
    const legacy = await request(app).get('/api/public/products?categoryId=toy').expect(200)
    expect(legacy.body.data).not.toHaveProperty('categories')
    expect(legacy.body.data.pagination.total).toBe(3)
    await request(app).get('/api/public/products?petType=invalid').expect(400)
  })

  it('filters and paginates products by categoryId, keyword, and petType', async () => {
    const { app } = createSeededApp(cleanups)

    const response = await request(app).get(
      '/api/public/products?categoryId=cat-snack&keyword=鸡肉&petType=cat&page=1&pageSize=1'
    )

    expect(response.status).toBe(200)
    expect(response.body.data.list).toHaveLength(1)
    expect(response.body.data.list[0].id).toBe('p-002')
    expect(response.body.data.pagination).toEqual({
      page: 1,
      pageSize: 1,
      total: 1,
      totalPages: 1
    })
  })

  it('returns product detail with ordered image list', async () => {
    const { app } = createSeededApp(cleanups)

    const response = await request(app).get('/api/public/products/p-001')

    expect(response.status).toBe(200)
    expect(response.body.data.item.id).toBe('p-001')
    expect(response.body.data.item.product_images).toHaveLength(1)
    expect(response.body.data.item.product_images[0].image_url).toContain(
      '/images/products/cat-food.svg'
    )
  })

  it('returns only active services for list and detail', async () => {
    const { app, db } = createSeededApp(cleanups)
    db.prepare('UPDATE services SET status = ? WHERE id = ?').run('inactive', 's-002')

    const listResponse = await request(app).get('/api/public/services')
    const detailResponse = await request(app).get('/api/public/services/s-002')

    expect(listResponse.status).toBe(200)
    expect(listResponse.body.data.list.map((item) => item.id)).toEqual(['s-001', 's-003', 's-004'])
    expect(detailResponse.status).toBe(404)
  })

  it('filters and sorts the full service catalog before paging, independently of title', async () => {
    const { app, db } = createSeededApp(cleanups)
    const list = async query => (await request(app).get('/api/public/services').query(query).expect(200)).body.data
    db.prepare("UPDATE services SET title='洗护中心 · 临时照看' WHERE id='s-004'").run()
    const first = await list({ category: 'boarding', petType: 'cat', keyword: '照看', pageSize: 1 })
    expect(first.list[0]).toMatchObject({ id: 's-004', category: 'boarding' })
    const sorted = await list({ maxMinutes: 60, sort: 'duration', pageSize: 1 })
    expect(sorted.list[0].id).toBe('s-003')
    expect(sorted.pagination.total).toBe(2)
    expect((await list({ sort: 'priceAsc', page: 2, pageSize: 1 })).list[0].id).toBe('s-004')
    expect((await list({ category: 'beauty', petType: 'cat' })).pagination.total).toBe(0)
    await request(app).get('/api/public/services?category=unknown').expect(400)
    const template = db.prepare("SELECT * FROM services WHERE id = 's-001'").get()
    const insert = db.prepare('INSERT INTO services VALUES (' + Object.keys(template).map(key => '@' + key).join(',') + ')')
    for (let i = 1; i <= 60; i++) insert.run({ ...template, id: 'test-' + (100 + i), category: 'boarding' })
    const last = await list({ category: 'boarding', page: 4, pageSize: 20 })
    expect(last.pagination).toMatchObject({ total: 61, totalPages: 4 })
    expect(last.list.map(service => service.id)).toEqual(['test-160'])
  })

  it('computes slot capacity usage and availability from bookings', async () => {
    const { app, db } = createSeededApp(cleanups)
    db.prepare('UPDATE bookings SET booking_date = ?').run(storeDay())

    const response = await request(app).get(
      `/api/public/stores/store-1/slots?date=${storeDay()}&serviceId=s-001`
    )

    expect(response.status).toBe(200)
    expect(response.body.data.list).toEqual([
      {
        id: 't-1',
        label: '10:00',
        start_time: '10:00',
        capacity: 3,
        used: 0,
        waiting: 0,
        remaining: 3,
        started: false,
        isAvailable: true
      },
      {
        id: 't-2',
        label: '11:30',
        start_time: '11:30',
        capacity: 1,
        used: 1,
        waiting: 0,
        remaining: 0,
        started: false,
        isAvailable: false
      },
      {
        id: 't-3',
        label: '14:30',
        start_time: '14:30',
        capacity: 2,
        used: 0,
        waiting: 0,
        remaining: 2,
        started: false,
        isAvailable: true
      }
    ])
  })

  it('hides a slot that has already started today', async () => {
    const { app, db } = createSeededApp(cleanups)
    const today = getStoreDateTime().date

    db.prepare("UPDATE time_slots SET start_time = '00:00' WHERE id = 't-1'").run()

    const response = await request(app).get(
      `/api/public/stores/store-1/slots?date=${today}&serviceId=s-001`
    )

    expect(response.status).toBe(200)
    expect(response.body.data.list.find((slot) => slot.id === 't-1')).toMatchObject({
      remaining: 3,
      isAvailable: false
    })
  })
})

describe('catalog search', () => {
  const cleanups = []
  afterEach(() => {
    while (cleanups.length) cleanups.pop()()
  })

  it('sorts before pagination and counts only goods available for sale', async () => {
    const { app, db } = createSeededApp(cleanups)
    const rows = db.prepare("SELECT id FROM products WHERE stock > 0 AND stock_status <> 'soldOut' ORDER BY member_price ASC, id").all()
    const result = await request(app).get('/api/public/products?available=1&sort=priceAsc&page=2&pageSize=3').expect(200)
    expect(result.body.data.pagination.total).toBe(rows.length)
    expect(result.body.data.list.map(p => p.id)).toEqual(rows.slice(3, 6).map(p => p.id))
    const popular = await request(app).get('/api/public/products?sort=popular&pageSize=1').expect(200)
    expect(popular.body.data.list[0].sold_count).toBe(db.prepare('SELECT max(sold_count) AS sold FROM products').get().sold)
  })

  it('combines literal keywords across fields, including full-width package sizes', async () => {
    const { app } = createSeededApp(cleanups)
    const find = async keyword => (await request(app).get('/api/public/products').query({ keyword }).expect(200)).body.data.list
    expect((await find('三文鱼   猫粮 １.５ＫＧ')).map(p => p.id)).toEqual(['p-001'])
    expect(await find('猫粮 10kg')).toEqual([])
    expect(await find('options')).toEqual([])
  })

  it('applies inclusive member price bounds before pagination including free items', async () => {
    const { app, db } = createSeededApp(cleanups)
    const find = async query => (await request(app).get('/api/public/products').query(query).expect(200)).body.data
    db.prepare("UPDATE products SET member_price=0 WHERE id='p-001'").run()
    expect((await find({ maxPrice: 0 })).list.map(p => p.id)).toEqual(['p-001'])
    const result = await find({ minPrice: 52, maxPrice: 62, pageSize: 2, page: 2, sort: 'priceAsc' })
    expect(result.pagination.total).toBe(3)
    expect(result.list.map(p => p.member_price)).toEqual([62])
    expect((await find({ petType: 'cat', minPrice: 52, maxPrice: 52 })).list.map(p => p.id)).toEqual(['p-002'])
  })

  it('rejects malformed or contradictory ranges and excessive result windows', async () => {
    const { app } = createSeededApp(cleanups)
    for (const query of [{ minPrice: -1 }, { maxPrice: '1.2' }, { minPrice: [2, 4] }, { page: '3abc' },
      { minPrice: 3, maxPrice: 0 }, { pageSize: 101 }, { page: 100001 }]) {
      await request(app).get('/api/public/products').query(query).expect(400)
    }
  })

  it('searches category names and tags and interprets percent as text', async () => {
    const { app, db } = createSeededApp(cleanups)
    db.prepare("UPDATE products SET tags_json = ? WHERE id = 'p-001'").run('["100%鲜肉"]')
    const tagged = await request(app).get('/api/public/products').query({ keyword: '100%' }).expect(200)
    expect(tagged.body.data.list.map(p => p.id)).toEqual(['p-001'])
    const food = await request(app).get('/api/public/products').query({ keyword: '主粮' }).expect(200)
    expect(food.body.data.list.map(p => p.id)).toEqual(['p-001', 'p-005'])
  })
})
