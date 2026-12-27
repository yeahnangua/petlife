import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { createDatabase } from '../src/db/index.js'
import { migrate } from '../src/db/migrate.js'
import { seed } from '../src/db/seed.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { createTestContext } from './helpers/createTestContext.js'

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

  return { app, db, ctx, authHeader: createDemoUserAuthHeader(db) }
}

function withAdminKey(ctx, builder) {
  return builder.set('x-admin-key', ctx.adminKey)
}

describe('verified purchase and appointment reviews', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()()
    }
  })

  for (const [kind, source, target, detail] of [
    ['product', 'order_item_001', 'p-001', '/orders/order_001'],
    ['service', 'booking_001', 's-001', '/bookings/booking_001']
  ]) {
    it('moderates ' + kind + ' reviews, separates private data, and handles stale changes', async () => {
      const { app, ctx, authHeader } = createSeededApp(cleanups)
      const api = '/api/user/reviews/' + kind + '/' + source
      const change = data => request(app).put(api).set(authHeader).send(data)
      const queue = () => withAdminKey(ctx, request(app).get('/api/admin/reviews'))
      const feed = () => request(app).get('/api/public/reviews/' + kind + '/' + target)
      const listing = async () => (await request(app).get('/api/public/' + kind + 's/' + target)).body.data.item
      const legacy = await listing()
      const created = { stars: 4, content: '体验很好，希望颜色更多' }
      await request(app).put(api).send(created).expect(401)
      await change({ ...created, stars: 1.5 }).expect(400)
      await change({ ...created, content: 'x'.repeat(301) }).expect(400)
      const { body: { data: { review } } } = await change(created).expect(200)
      expect(review).toMatchObject({ ...created, status: 'pending', revision: 1 })
      await change(created).expect(409)
      expect((await feed()).body.data.list).toEqual([])
      expect((await listing()).verified_count).toBe(0)
      const mine = (await request(app).get('/api/user' + detail).set(authHeader)).body.data
      expect((mine.booking || mine.order.items[0]).review.id).toBe(review.id)
      expect((await queue()).body.data.list).toHaveLength(1)
      const moderate = data => withAdminKey(ctx, request(app).put('/api/admin/reviews/' + review.id)).send(data)
      const decision = { status: 'published', response: '谢谢建议', revision: 1 }
      await moderate({ ...decision, status: 'hidden', response: '' }).expect(400)
      await moderate(decision).expect(200)
      await moderate(decision).expect(409)
      await change({ ...review, stars: 5 }).expect(409)
      const publicPage = await feed()
      expect(publicPage.headers['cache-control']).toBe('no-store')
      expect(publicPage.body.data.list).toEqual([{ ...created, response: '谢谢建议', updated_at: expect.any(String) }])
      expect(await listing()).toMatchObject({ verified_count: 1, review_count: 1, rating: 4 })
      const collection = (await request(app).get('/api/public/' + kind + 's?sort=rating&pageSize=50')).body.data.list
      expect(collection.find(item => item.id === target)).toMatchObject({ rating: 4, verified_count: 1 })
      const edited = await change({ ...review, stars: 5, revision: 2 }).expect(200)
      expect(edited.body.data.review).toMatchObject({ response: '', status: 'pending', revision: 3 })
      await moderate({ status: 'hidden', response: '请移除个人信息', revision: 3 }).expect(200)
      expect((await feed()).body.data.list).toEqual([])
      expect(await listing()).toMatchObject({ verified_count: 0, rating: legacy.rating })
      await request(app).delete(api).set(authHeader).send({ id: review.id, revision: 3 }).expect(409)
      await request(app).delete(api).set(authHeader).send({ id: review.id, revision: 4 }).expect(200)
      expect((await queue()).body.data.counts).toEqual({})
    })
  }

  it('requires a completed record owned by the customer, and removes reviews when reseeding', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)
    const write = () => request(app).put('/api/user/reviews/product/order_item_001').set(authHeader)
      .send({ stars: 3, content: '已收到' })
    db.exec("UPDATE orders SET status='pendingReceipt'")
    await write().expect(409)
    db.exec(`INSERT INTO users(id,nickname,phone,avatar_url,member_level,points,created_at,updated_at) SELECT 'second',nickname,phone,avatar_url,member_level,points,created_at,updated_at FROM users;
      UPDATE orders SET status='completed', user_id='second'`)
    await write().expect(404)
    db.exec("UPDATE orders SET user_id='u_demo_001'")
    await write().expect(200)
    migrate(db)
    expect(db.prepare('SELECT count(*) AS n FROM reviews').get().n).toBe(1)
    seed(db)
    expect(db.prepare('SELECT count(*) AS n FROM reviews').get().n).toBe(0)
  })
})
