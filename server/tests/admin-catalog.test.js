import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import request from 'supertest'
import { updateProductInventory } from '../src/repositories/productRepository.js'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { createDatabase } from '../src/db/index.js'
import { migrate } from '../src/db/migrate.js'
import { seed } from '../src/db/seed.js'
import { createTestContext } from './helpers/createTestContext.js'

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+pF9sAAAAASUVORK5CYII=',
  'base64'
)

function createSeededApp(cleanups, { allowPrivateImageUrls = false } = {}) {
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
    allowPrivateImageUrls,
    database: db
  })

  return { app, db, ctx }
}

function withAdminKey(ctx, builder) {
  return builder.set('x-admin-key', ctx.adminKey)
}

function createImageServer(handler) {
  const server = createServer(handler)

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolve({
        url: `http://127.0.0.1:${address.port}/remote-product.png`,
        close: () => new Promise((done) => server.close(done))
      })
    })
  })
}

describe('admin upload and catalog apis', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()()
    }
  })

  it('returns 401 when admin key is missing', async () => {
    const { app } = createSeededApp(cleanups)

    const response = await request(app).get('/api/admin/categories')

    expect(response.status).toBe(401)
    expect(response.body.message).toBe('unauthorized')
  })

  it('rejects non-image uploads and returns a stable uploads url for image files', async () => {
    const { app, ctx } = createSeededApp(cleanups)

    const invalidUpload = await withAdminKey(
      ctx,
      request(app)
        .post('/api/admin/uploads/images')
        .attach('file', Buffer.from('not-an-image'), {
          filename: 'note.txt',
          contentType: 'text/plain'
        })
    )

    expect(invalidUpload.status).toBe(400)
    expect(invalidUpload.body.message).toBe('only image uploads are allowed')

    const uploadResponse = await withAdminKey(
      ctx,
      request(app)
        .post('/api/admin/uploads/images')
        .attach('file', PNG_1X1, {
          filename: 'tiny.png',
          contentType: 'image/png'
        })
    )

    expect(uploadResponse.status).toBe(200)
    expect(uploadResponse.body.data.file.url).toMatch(/^\/uploads\/\d{4}\/\d{2}\//)

    const relativePath = uploadResponse.body.data.file.url.replace('/uploads/', '')
    expect(existsSync(join(ctx.uploadDir, relativePath))).toBe(true)
  })

  it('checks image content and chooses the saved extension from the format', async () => {
    const { app, ctx } = createSeededApp(cleanups)
    const upload = bytes => withAdminKey(ctx, request(app).post('/api/admin/uploads/images')
      .attach('file', bytes, { filename: 'cover.txt', contentType: 'image/png' }))
    expect((await upload(Buffer.from('not an image'))).status).toBe(400)
    const result = await upload(PNG_1X1)
    expect(result.body.data.file.url).toMatch(/\.png$/)
    const image = await request(app).get(result.body.data.file.url)
    expect(image.type).toBe('image/png')
    expect(image.body).toEqual(PNG_1X1)
  })

  it('downloads remote image uploads into the local uploads directory', async () => {
    const { app, ctx } = createSeededApp(cleanups, { allowPrivateImageUrls: true })
    const imageServer = await createImageServer((_req, res) => {
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': PNG_1X1.length
      })
      res.end(PNG_1X1)
    })
    cleanups.push(() => imageServer.close())

    const response = await withAdminKey(
      ctx,
      request(app)
        .post('/api/admin/uploads/images/from-url')
        .send({ url: imageServer.url })
    )

    expect(response.status).toBe(200)
    expect(response.body.data.file.url).toMatch(/^\/uploads\/\d{4}\/\d{2}\//)
    expect(response.body.data.file.mime_type).toBe('image/png')

    const relativePath = response.body.data.file.url.replace('/uploads/', '')
    expect(existsSync(join(ctx.uploadDir, relativePath))).toBe(true)
  })

  it('blocks private-network image imports unless explicitly enabled', async () => {
    const { app, ctx } = createSeededApp(cleanups, { allowPrivateImageUrls: false })

    const response = await withAdminKey(
      ctx,
      request(app)
        .post('/api/admin/uploads/images/from-url')
        .send({ url: 'http://127.0.0.1:8787/internal.png' })
    )

    expect(response.status).toBe(400)
    expect(response.body.message).toBe('image url host is not allowed')
  })

  it('supports category, store, and time-slot crud for unreferenced records', async () => {
    const { app, ctx } = createSeededApp(cleanups)

    const createCategory = await withAdminKey(
      ctx,
      request(app).post('/api/admin/categories').send({
        name: '玩具',
        slug: 'toy-extra',
        pet_type: 'all',
        sort_order: 9,
        cover_url: '/uploads/2026/04/toy.png',
        is_enabled: true
      })
    )

    expect(createCategory.status).toBe(201)
    expect(createCategory.body.data.item.slug).toBe('toy-extra')

    const updateCategory = await withAdminKey(
      ctx,
      request(app).put(`/api/admin/categories/${createCategory.body.data.item.id}`).send({
        name: '互动玩具',
        slug: 'toy-extra',
        pet_type: 'all',
        sort_order: 7,
        cover_url: '/uploads/2026/04/toy-updated.png',
        is_enabled: true
      })
    )

    expect(updateCategory.status).toBe(200)
    expect(updateCategory.body.data.item.name).toBe('互动玩具')

    const createStore = await withAdminKey(
      ctx,
      request(app).post('/api/admin/stores').send({
        name: 'PetLife 生活馆 · 浦东店',
        phone: '021-68551234',
        address: '上海市浦东新区世纪大道 1001 号',
        business_hours: '10:00-21:00',
        cover_url: '/uploads/2026/04/store.png',
        status: 'active'
      })
    )

    expect(createStore.status).toBe(201)
    expect(createStore.body.data.item.name).toContain('浦东店')

    const updateStore = await withAdminKey(
      ctx,
      request(app).put(`/api/admin/stores/${createStore.body.data.item.id}`).send({
        name: 'PetLife 生活馆 · 浦东世纪店',
        phone: '021-68551234',
        address: '上海市浦东新区世纪大道 1001 号',
        business_hours: '10:00-22:00',
        cover_url: '/uploads/2026/04/store-2.png',
        status: 'inactive'
      })
    )

    expect(updateStore.status).toBe(200)
    expect(updateStore.body.data.item.status).toBe('inactive')

    const createTimeSlot = await withAdminKey(
      ctx,
      request(app).post('/api/admin/time-slots').send({
        label: '18:00',
        start_time: '18:00',
        end_time: '19:00',
        capacity: 4,
        sort_order: 9,
        is_enabled: true
      })
    )

    expect(createTimeSlot.status).toBe(201)
    for (const end_time of ['18:00', '17:30', '29:30', '19:99']) {
      const invalid = await withAdminKey(ctx, request(app).post('/api/admin/time-slots').send({
        label: '18:00', start_time: '18:00', end_time, capacity: 1, sort_order: 2, is_enabled: true
      }))
      expect(invalid.status).toBe(400)
    }
    expect(createTimeSlot.body.data.item.capacity).toBe(4)

    const updateTimeSlot = await withAdminKey(
      ctx,
      request(app).put(`/api/admin/time-slots/${createTimeSlot.body.data.item.id}`).send({
        label: '18:30',
        start_time: '18:30',
        end_time: '19:30',
        capacity: 2,
        sort_order: 10,
        is_enabled: false
      })
    )

    expect(updateTimeSlot.status).toBe(200)
    expect(updateTimeSlot.body.data.item.is_enabled).toBe(false)

    const deleteCategory = await withAdminKey(
      ctx,
      request(app).delete(`/api/admin/categories/${createCategory.body.data.item.id}`)
    )
    const deleteStore = await withAdminKey(
      ctx,
      request(app).delete(`/api/admin/stores/${createStore.body.data.item.id}`)
    )
    const deleteTimeSlot = await withAdminKey(
      ctx,
      request(app).delete(`/api/admin/time-slots/${createTimeSlot.body.data.item.id}`)
    )

    expect(deleteCategory.status).toBe(200)
    expect(deleteStore.status).toBe(200)
    expect(deleteTimeSlot.status).toBe(200)

    const categoriesResponse = await withAdminKey(ctx, request(app).get('/api/admin/categories'))
    const storesResponse = await withAdminKey(ctx, request(app).get('/api/admin/stores'))
    const timeSlotsResponse = await withAdminKey(ctx, request(app).get('/api/admin/time-slots'))

    expect(categoriesResponse.body.data.list.map((item) => item.id)).not.toContain(
      createCategory.body.data.item.id
    )
    expect(storesResponse.body.data.list.map((item) => item.id)).not.toContain(
      createStore.body.data.item.id
    )
    expect(timeSlotsResponse.body.data.list.map((item) => item.id)).not.toContain(
      createTimeSlot.body.data.item.id
    )
  })

  it('filters across the complete admin catalog before paging with a stable order', async () => {
    const { app, db, ctx } = createSeededApp(cleanups)
    const read = (path, query) => withAdminKey(ctx, request(app).get('/api/admin/' + path).query(query))
    for (const table of ['products', 'services']) {
      const row = db.prepare('SELECT * FROM ' + table + ' LIMIT 1').get()
      const insert = db.prepare('INSERT INTO ' + table + ' VALUES (' + Object.keys(row).map(k => '@' + k).join(',') + ')')
      for (let n = 0; n < 51; n++) {
        insert.run({ ...row, id: 'sample-' + String(n).padStart(2, '0'), title: '门店%_' + n, status: 'active' })
      }
      const query = { keyword: '门店%_', status: 'active', page: 3, pageSize: 20 }
      const { list, pagination } = (await read(table, query).expect(200)).body.data
      expect(pagination).toEqual({ page: 3, pageSize: 20, total: 51, totalPages: 3 })
      expect(list).toHaveLength(11)
      expect(list[10].id).toBe('sample-00')
      const match = await read(table, { keyword: 'SAMPLE-00', page: 1 }).expect(200)
      expect(match.body.data.list).toHaveLength(1)
      expect((await read(table, { id: row.id })).body.data.list).toHaveLength(1)
      expect((await read(table, {})).body.data.list.length).toBeGreaterThan(51)
      await read(table, { status: 'bogus' }).expect(400)
      await read(table, { keyword: ['a', 'b'] }).expect(400)
      await read(table, { pageSize: 101 }).expect(400)
    }
    db.exec(`UPDATE products SET stock=50, stock_status='inStock';
      UPDATE products SET stock=5, status='active' WHERE id IN ('p-002','p-003');
      UPDATE products SET stock_status='soldOut' WHERE id='p-003';
      UPDATE products SET stock=0, status='inactive' WHERE id='p-001'`)
    const byStock = async stock => (await read('products', { stock, page: 1 })).body.data.list.map(i => i.id)
    expect(await byStock('low')).toEqual(['p-002'])
    expect(await byStock('soldOut')).toEqual(['p-003'])
    expect(await byStock('waiting')).toEqual([])
    await read('products', { stock: 'bogus' }).expect(400)
    await read('services', { category: 'bogus' }).expect(400)
    const result = await read('services', { category: 'bath', pageSize: 2 }).expect(200)
    expect(result.body.data.list.every(row => row.category === 'bath')).toBe(true)
  })

  it('creates and updates products and services', async () => {
    const { app, ctx } = createSeededApp(cleanups)

    const createProduct = await withAdminKey(
      ctx,
      request(app).post('/api/admin/products').send({
        category_id: 'cat-snack',
        title: '冻干鹌鹑小食',
        subtitle: '高蛋白 · 训练奖励',
        pet_type: 'cat',
        price: 88,
        member_price: 76,
        original_price: 98,
        stock: 36,
        stock_status: 'inStock',
        badge: '新品',
        tags: ['高蛋白', '无添加'],
        specs: [{ group: '规格', options: ['80g'] }],
        summary: ['鹌鹑整肉冻干', '适合作为训练奖励'],
        suitable_text: '适合 3 月龄以上猫咪',
        cover_url: '/uploads/2026/04/product.png',
        status: 'active',
        image_urls: ['/uploads/2026/04/product-1.png', '/uploads/2026/04/product-2.png']
      })
    )

    expect(createProduct.status).toBe(201)
    expect(createProduct.body.data.item.title).toBe('冻干鹌鹑小食')
    expect(createProduct.body.data.item.image_urls).toHaveLength(2)

    const updateProduct = await withAdminKey(
      ctx,
      request(app).put(`/api/admin/products/${createProduct.body.data.item.id}`).send({
        revision: createProduct.body.data.item.revision,
        category_id: 'cat-snack',
        title: '冻干鹌鹑小食 · 升级版',
        subtitle: '高蛋白 · 训练奖励',
        pet_type: 'cat',
        price: 92,
        member_price: 79,
        original_price: 108,
        stock: 20,
        stock_status: 'inStock',
        badge: '热卖',
        tags: ['高蛋白', '无添加'],
        specs: [{ group: '规格', options: ['80g', '120g'] }],
        summary: ['鹌鹑整肉冻干', '适合作为训练奖励'],
        suitable_text: '适合 3 月龄以上猫咪',
        cover_url: '/uploads/2026/04/product-updated.png',
        status: 'inactive',
        image_urls: ['/uploads/2026/04/product-3.png']
      })
    )

    expect(updateProduct.status).toBe(200)
    expect(updateProduct.body.data.item.title).toContain('升级版')
    expect(updateProduct.body.data.item.status).toBe('inactive')
    expect(updateProduct.body.data.item.image_urls).toEqual(['/uploads/2026/04/product-3.png'])

    const createService = await withAdminKey(
      ctx,
      request(app).post('/api/admin/services').send({
        title: '深层护理 · 换毛季套餐',
        subtitle: '深层清洁 · 顺毛护理',
        pet_type: 'all',
        price: 188,
        member_price: 168,
        original_price: 208,
        duration_minutes: 90,
        badge: '限定',
        highlights: ['深层清洁', '顺毛精华'],
        summary: ['短毛猫', '短毛犬 10kg 以内'],
        notice: ['请提前 15 分钟到店'],
        cover_url: '/uploads/2026/04/service.png',
        status: 'active',
        image_urls: ['/uploads/2026/04/service-1.png']
      })
    )

    expect(createService.status).toBe(201)
    expect(createService.body.data.item.title).toContain('换毛季')

    const updateService = await withAdminKey(
      ctx,
      request(app).put(`/api/admin/services/${createService.body.data.item.id}`).send({
        revision: createService.body.data.item.revision,
        category: 'beauty',
        title: '深层护理 · 换毛季套餐 Plus',
        subtitle: '深层清洁 · 顺毛护理',
        pet_type: 'all',
        price: 198,
        member_price: 178,
        original_price: 228,
        duration_minutes: 100,
        badge: '限定',
        highlights: ['深层清洁', '顺毛精华'],
        summary: ['短毛猫', '短毛犬 10kg 以内'],
        notice: ['请提前 15 分钟到店'],
        cover_url: '/uploads/2026/04/service-updated.png',
        status: 'inactive',
        image_urls: ['/uploads/2026/04/service-2.png', '/uploads/2026/04/service-3.png']
      })
    )

    expect(updateService.status).toBe(200)
    expect(updateService.body.data.item.duration_minutes).toBe(100)
    expect(updateService.body.data.item.image_urls).toHaveLength(2)
    expect(updateService.body.data.item).toMatchObject({ category: 'beauty', revision: 1 })
    const url = '/api/admin/services/' + createService.body.data.item.id
    await withAdminKey(ctx, request(app).put(url).send(createService.body.data.item)).expect(409)
    await withAdminKey(ctx, request(app).put(url).send({ ...updateService.body.data.item, category: 'unknown' })).expect(400)
  })

  it('applies conservative delete rules for referenced catalog records', async () => {
    const { app, ctx, db } = createSeededApp(cleanups)

    const deleteCategory = await withAdminKey(
      ctx,
      request(app).delete('/api/admin/categories/cat-food')
    )
    const deleteProduct = await withAdminKey(ctx, request(app).delete('/api/admin/products/p-001'))
    const deleteService = await withAdminKey(ctx, request(app).delete('/api/admin/services/s-001'))
    const deleteTimeSlot = await withAdminKey(ctx, request(app).delete('/api/admin/time-slots/t-2'))

    expect(deleteCategory.status).toBe(409)
    expect(deleteCategory.body.message).toBe('category has active products')

    expect(deleteProduct.status).toBe(200)
    expect(deleteProduct.body.data.item.status).toBe('inactive')
    expect(db.prepare('SELECT status FROM products WHERE id = ?').get('p-001').status).toBe('inactive')

    expect(deleteService.status).toBe(200)
    expect(deleteService.body.data.item.status).toBe('inactive')
    expect(db.prepare('SELECT status FROM services WHERE id = ?').get('s-001').status).toBe('inactive')

    expect(deleteTimeSlot.status).toBe(200)
    expect(deleteTimeSlot.body.data.item.is_enabled).toBe(false)
    expect(db.prepare('SELECT is_enabled FROM time_slots WHERE id = ?').get('t-2').is_enabled).toBe(0)
  })
  it('preserves customer selections, stock history and galleries when retiring items without orders', async () => {
    const { app, ctx, db } = createSeededApp(cleanups)
    const path = '/api/admin/products'
    const template = (await withAdminKey(ctx, request(app).get(path))).body.data.list[0]
    const create = async () => (await withAdminKey(ctx, request(app).post(path).send({
      ...template, stock: 12, image_urls: ['/uploads/first.png', '/uploads/second.png']
    })).expect(201)).body.data.item
    const retire = (id, revision) => withAdminKey(ctx, request(app).delete(path + '/' + id).query({ revision }))
    for (const sql of [
      "INSERT INTO cart_items VALUES ('line', 'u_demo_001', ?, 'x', 'x', 1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
      "INSERT INTO favorites(user_id,product_id) VALUES ('u_demo_001',?)",
      "INSERT INTO restock_watches(user_id,product_id) VALUES ('u_demo_001',?)",
      "INSERT INTO stock_movements(product_id,kind,previous,balance) VALUES (?, 'receive', 11, 12)"
    ]) {
      const item = await create()
      db.prepare(sql).run(item.id)
      const response = await retire(item.id, 0).expect(200)
      expect(response.body.data.item).toMatchObject({ status: 'inactive', revision: 1, image_urls: item.image_urls })
      await retire(item.id, 0).expect(409)
      expect((await retire(item.id, 1)).body.data.item.revision).toBe(1)
    }
    const item = await create()
    await retire(item.id, -1).expect(400)
    await retire(item.id, 1).expect(409)
    await retire(item.id, 0).expect(200)
    for (const table of ['product_images', 'stock_movements']) {
      expect(db.prepare('SELECT 1 FROM ' + table + ' WHERE product_id=?').get(item.id)).toBeUndefined()
    }
    expect(db.pragma('foreign_key_check')).toEqual([])
  })

  it('keeps the updated service active if a stale list attempts deletion', async () => {
    const { app, ctx, db } = createSeededApp(cleanups)
    db.exec("UPDATE services SET revision=1 WHERE id='s-001'")
    await withAdminKey(ctx, request(app).delete('/api/admin/services/s-001?revision=0')).expect(409)
    expect(db.prepare("SELECT status FROM services WHERE id='s-001'").get().status).toBe('active')
  })

  it('rejects stale slot saves and removals even when a second editor restored the same values', async () => {
    const { app, ctx, db } = createSeededApp(cleanups)
    const path = '/api/admin/time-slots'
    const url = path + '/t-2'
    const read = async () => (await withAdminKey(ctx, request(app).get(path)).expect(200))
      .body.data.list.find(item => item.id === 't-2')
    const update = data => withAdminKey(ctx, request(app).put(url).send(data))
    const before = await read()
    expect(before.revision).toBe(0)
    const first = await update({ ...before, capacity: 3 }).expect(200)
    expect(first.body.data.item.revision).toBe(1)
    await update({ ...before, revision: 1 }).expect(200)
    await update({ ...before, is_enabled: false }).expect(409)
    await withAdminKey(ctx, request(app).delete(url).query({ revision: 0 })).expect(409)
    expect(await read()).toMatchObject({ ...before, revision: 2, updated_at: expect.any(String) })
    const removed = await withAdminKey(ctx, request(app).delete(url).query({ revision: 2 })).expect(200)
    expect(removed.body.data.item).toMatchObject({ is_enabled: false, revision: 3 })
    await update({ ...before, revision: 2 }).expect(409)
    db.exec("UPDATE stores SET revision=1 WHERE id='store-1'")
    await withAdminKey(ctx, request(app).delete('/api/admin/stores/store-1?revision=0')).expect(409)
    expect(db.prepare("SELECT status FROM stores WHERE id='store-1'").pluck().get()).toBe('active')
  })

  it('rejects stale inventory and stale edits in the same second, without replacing photos', async () => {
    const { app, ctx, db } = createSeededApp(cleanups)
    const load = async () => (await withAdminKey(ctx, request(app).get('/api/admin/products')).expect(200))
      .body.data.list.find(item => item.id === 'p-001')
    const update = payload => withAdminKey(ctx, request(app).put('/api/admin/products/p-001').send(payload))
    const old = await load()
    expect(old.revision).toBe(0)
    updateProductInventory(db, { id: old.id, stock: 3, stock_status: 'inStock', updated_at: old.updated_at })
    await update({ ...old, image_urls: [] }).expect(409)
    const current = await load()
    expect(current).toMatchObject({ stock: 3, low_stock: true, revision: 1, image_urls: old.image_urls })
    await update({ ...current, revision: undefined }).expect(400)
    await update({ ...current, stock: '2.5' }).expect(400)
    await update({ ...current, stock: 13, image_urls: ['/uploads/2.png', '/uploads/1.png'] }).expect(200)
    await update(current).expect(409)
    expect(await load()).toMatchObject({ revision: 2, stock: 13, low_stock: false, image_urls: ['/uploads/2.png', '/uploads/1.png'] })
    migrate(db)
    expect((await load()).revision).toBe(2)
  })

})
