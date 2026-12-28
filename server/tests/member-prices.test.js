import { beforeEach, afterEach, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { migrate } from '../src/db/migrate.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { createTestContext } from './helpers/createTestContext.js'

let ctx, app, db, user, admin
beforeEach(() => {
  ctx = createTestContext()
  app = createApp({ ...ctx, demoLoginEnabled: true })
  db = app.locals.db
  user = createDemoUserAuthHeader(db)
  admin = { 'x-admin-key': ctx.adminKey }
})
afterEach(() => {
  db.close()
  ctx.cleanup()
})

const root = '/api/user/inbox/prices'
const target = root + '/p-001'
const batch = '/api/admin/markdowns'
const history = '/api/public/products/p-001/prices'
const items = [{ id: 'p-001', amount: 215, revision: 0 }, { id: 'p-002', amount: 44, revision: 0 }]
const read = async (url, auth = {}) => (await request(app).get(url).set(auth).expect(200)).body.data
const subscribe = amount => request(app).put(target).set(user).send({ target: amount })
const post = (rows, path = batch) => request(app).post(path).set(admin).send({ items: rows })
const amounts = async () => (await read(history)).list.map(row => row.amount)

it('starts with actual prices, migrates repeatedly and never publishes draft prices', async () => {
  migrate(db)
  await request(app).get(history).expect('Cache-Control', 'no-store')
  expect(await amounts()).toEqual([248])
  db.exec("UPDATE products SET status='inactive', member_price=199 WHERE id='p-001'")
  await request(app).get(history).expect(404)
  db.exec("UPDATE products SET status='active', member_price=230 WHERE id='p-001'")
  db.exec("UPDATE products SET stock=12, member_price=230 WHERE id='p-001'")
  migrate(db)
  expect(await amounts()).toEqual([230, 248])
  for (let i = 1; i <= 28; i++) db.prepare("UPDATE products SET member_price=? WHERE id='p-001'").run(i)
  expect(await amounts()).toEqual(Array.from({ length: 20 }, (_, i) => 28 - i))
})

it('keeps targets private, replaceable, validated and cancellable', async () => {
  await request(app).put(target).send({ target: 200 }).expect(401)
  await request(app).get(root).expect(401)
  for (const amount of [0, -1, 1.2, '2', null, true]) await subscribe(amount).expect(400)
  await subscribe(248).expect(409)
  await subscribe(240).expect(200)
  await subscribe(215).expect(200)
  expect((await read(root, user)).list).toMatchObject([{ target: 215, amount: 248 }])
  db.exec("INSERT INTO users(id,nickname,phone,avatar_url,member_level,points,created_at,updated_at) SELECT 'u2',nickname,phone,avatar_url,member_level,points,created_at,updated_at FROM users WHERE id='u_demo_001'")
  db.exec("UPDATE user_sessions SET user_id='u2'")
  expect((await read(target, user)).target).toBeNull()
  await request(app).delete(target).set(user).expect(200)
  db.exec("UPDATE user_sessions SET user_id='u_demo_001'")
  expect((await read(target, user)).target).toBe(215)
  await request(app).delete(target).set(user).expect(200)
  expect((await read(root, user)).list).toEqual([])
})

it('waits for available stock and sends a single inbox event at the advertised price', async () => {
  await subscribe(225).expect(200)
  db.exec("UPDATE products SET stock=0, member_price=224 WHERE id='p-001'")
  expect((await read(target, user)).target).toBe(225)
  db.exec("BEGIN; UPDATE products SET stock=5 WHERE id='p-001'; ROLLBACK")
  expect((await read(target, user)).target).toBe(225)
  db.exec("UPDATE products SET stock=2, member_price=235 WHERE id='p-001'")
  expect((await read(target, user)).target).toBe(225)
  db.exec("UPDATE categories SET is_enabled=0 WHERE id='cat-food'")
  db.exec("UPDATE products SET member_price=190 WHERE id='p-001'")
  await request(app).get(history).expect(404)
  expect((await read(root, user)).list[0].amount).toBeNull()
  db.exec("UPDATE categories SET is_enabled=1 WHERE id='cat-food'")
  db.exec("UPDATE products SET member_price=180 WHERE id='p-001'")
  expect((await read('/api/user/inbox', user)).list).toMatchObject([
    { event: 'product.price', source: 'p-001', summary: expect.stringContaining('¥190') }
  ])
  expect(await amounts()).toEqual([180, 190, 235, 224, 248])
  expect((await read(target, user)).target).toBeNull()
})

it('previews without writing, checks all revisions at publish time and rolls back stale batches', async () => {
  await request(app).get(batch).expect(401)
  await request(app).post(batch).send({ items }).expect(401)
  await subscribe(215).expect(200)
  const catalog = await read(batch + '?watched=1&q=p-00', admin)
  expect(catalog.list).toMatchObject([{ id: 'p-001', waiting: 1 }])
  expect(catalog.list[0]).not.toHaveProperty('target')
  expect((await post(items, batch + '/preview').expect(200)).body.data.notifications).toBe(1)
  expect(await amounts()).toEqual([248])
  db.exec("UPDATE products SET revision=1 WHERE id='p-002'")
  await post(items).expect(409)
  expect(await amounts()).toEqual([248])
  expect((await read(target, user)).target).toBe(215)
  await post([items[0], { ...items[1], revision: 1 }]).expect(200)
  expect(await amounts()).toEqual([215, 248])
  expect(db.prepare("SELECT member_price, revision FROM products WHERE id='p-002'").get()).toEqual({ member_price: 44, revision: 2 })
  expect((await read(target, user)).target).toBeNull()
  await post(items).expect(409)
})

it('rejects invalid batches, increases, duplicates and unavailable products', async () => {
  for (const rows of [[], null, [null], [items[0], items[0]], ...[249, 248, '10', 0, 1.1].map(amount => [{ ...items[0], amount }])]) {
    await post(rows).expect(400)
  }
  await post([{ ...items[0], id: 'p-008' }]).expect(409)
  expect(await amounts()).toEqual([248])
})

it('filters recent reductions across the whole catalog and excludes old, reversed and list-price discounts', async () => {
  const filter = '/api/public/products?facets=1&drops=1&pageSize=1'
  expect((await read(filter)).pagination.total).toBe(0)
  await post(items).expect(200)
  const first = await read(filter)
  expect(first.pagination.total).toBe(2)
  expect(first.categories.reduce((n, row) => n + row.count, 0)).toBe(2)
  expect(first.list).toMatchObject([{ id: 'p-001', price_drop: 33 }])
  expect((await read(filter + '&page=2')).list).toMatchObject([{ id: 'p-002', price_drop: 8 }])
  expect((await read(filter + '&maxPrice=60')).pagination.total).toBe(1)
  db.exec("UPDATE member_prices SET observed_at=datetime('now','-8 days') WHERE product_id='p-002'")
  db.exec("UPDATE products SET member_price=226 WHERE id='p-001'")
  expect((await read(filter)).pagination.total).toBe(0)
})
