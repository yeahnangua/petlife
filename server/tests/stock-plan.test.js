import { beforeEach, afterEach, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { createTestContext } from './helpers/createTestContext.js'
import { getStoreDateTime } from '../src/utils/storeTime.js'
import { shiftDay, reportWindow } from '../src/utils/reportWindow.js'

let ctx, app, db, auth, admin
beforeEach(() => {
  ctx = createTestContext()
  app = createApp({ ...ctx, demoLoginEnabled: true })
  db = app.locals.db
  auth = createDemoUserAuthHeader(db)
  admin = { 'x-admin-key': ctx.adminKey }
})
afterEach(() => {
  db.close()
  ctx.cleanup()
})

const path = '/api/admin/stock-plan'
const read = async (params = {}) => (await request(app).get(path).set(admin).query(params)
  .expect('Cache-Control', 'no-store').expect(200)).body.data
const receive = (items, note) => request(app).post(path + '/receive').set(admin).send({ items, note })
const bag = { id: 'p-008', revision: 0, quantity: 7 }
const food = { id: 'p-001', revision: 0, quantity: 5 }
const watchers = () => db.prepare('SELECT COUNT(*) FROM restock_watches').pluck().get()
const messages = () => db.prepare("SELECT COUNT(*) FROM inbox WHERE event='product.restock'").pluck().get()
const ledger = () => db.prepare('SELECT product_id, previous, balance, kind, note FROM stock_movements ORDER BY id').all()
const watch = () => request(app).put('/api/user/inbox/watches/p-008').set(auth).expect(200)

it('plans with complete local days, ignores cancelled orders and counts demand once across variants', async () => {
  const today = getStoreDateTime().date
  const { first, next } = reportWindow(shiftDay(today, -1), 30, today)
  const order = db.prepare('SELECT * FROM orders').get()
  const add = db.prepare('INSERT INTO orders VALUES (' + Object.keys(order).map(key => '@' + key).join(',') + ')')
  db.prepare("UPDATE orders SET created_at=? WHERE id='order_001'").run(first)
  db.exec("UPDATE order_items SET quantity=40; UPDATE products SET stock=3 WHERE id='p-001'")
  db.exec("INSERT INTO order_items SELECT 'x',order_id,product_id,'粮','', '1.5kg · 鸡肉', 10, 3, 30 FROM order_items")
  for (const [id, status, date] of [['cancelled', 'cancelled', first], ['today', 'pendingShipment', next]]) {
    add.run({ ...order, id, order_no: id, status, created_at: date })
    db.prepare("INSERT INTO order_items SELECT ?,?,'p-001','粮','','1.5kg · 鸡肉', 1, 50, 50").run(id, id)
  }
  const plan = await read()
  expect(plan.counts).toMatchObject({ needed: 2, empty: 1, units: 29 })
  expect(plan.list[1]).toMatchObject({ id: food.id, units: 43, target: 21, suggested: 18 })
  expect((await read({ days: 7, q: 'P-001' })).list[0]).toMatchObject({ units: 43, target: 11, suggested: 8 })
  expect((await read({ days: 30, q: '鲜肉' })).list[0]).toMatchObject({ target: 43, suggested: 40 })
  expect(JSON.stringify(plan)).not.toMatch(/phone|address|user_id|receiver|remark/)
})

it('separates manually held stock, paginates all results and validates filters', async () => {
  await request(app).get(path).set(auth).expect(401)
  await request(app).post(path + '/receive').set(auth).send({ items: [bag] }).expect(401)
  for (const q of [{ days: 365 }, { page: -1 }, { status: 'constructor' }, { q: 'a'.repeat(101) }]) {
    await request(app).get(path).set(admin).query(q).expect(400)
  }
  db.exec("UPDATE products SET stock_status='soldOut',stock=3 WHERE id='p-001'")
  const product = db.prepare("SELECT * FROM products WHERE id='p-001'").get()
  const add = db.prepare('INSERT INTO products VALUES (' + Object.keys(product).map(key => '@' + key).join(',') + ')')
  for (let i = 0; i < 26; i++) add.run({ ...product, id: 'held_' + i })
  const plan = await read({ status: 'held', page: 90 })
  expect(plan.pagination).toEqual({ page: 2, total: 27, totalPages: 2, pageSize: 20 })
  expect(plan.list.every(row => !row.suggested && row.held)).toBe(true)
  expect((await read({ q: '%' })).list).toEqual([])
  expect((await read()).counts.needed).toBe(1)
  await receive([food]).expect(409)
  db.exec("UPDATE products SET status='inactive' WHERE id='p-008'")
  expect((await read({ status: 'empty' })).list).toEqual([])
  await receive([bag]).expect(409)
})

it('commits each receipt once across concurrent submissions and sends the arrival message', async () => {
  await watch()
  expect((await read({ status: 'waiting' })).list[0]).toMatchObject({ waiting: 1, stock: 0 })
  const results = await Promise.all([receive([bag, food], '  到货  '), receive([bag, food], '  到货  ')])
  expect(results.map(r => r.status).sort()).toEqual([200, 409])
  expect(results.find(r => r.status === 200).body.data).toEqual({ products: 2, units: 12 })
  expect(ledger()).toEqual([
    { product_id: bag.id, previous: 0, balance: 7, kind: 'receive', note: '到货' },
    { product_id: food.id, previous: 48, balance: 53, kind: 'receive', note: '到货' }
  ])
  expect(watchers()).toBe(0)
  expect(messages()).toBe(1)
  expect((await read()).list[0]).toMatchObject({ stock: 7, revision: 1, suggested: 4 })
})

it('rejects malformed, duplicate and stale lines without touching any stock', async () => {
  for (const items of [[], [null], [bag, bag], [bag, { ...food, quantity: 1.1 }], [{ ...food, revision: null }],
    [{ ...food, quantity: 0 }], [{ ...food, quantity: Number.MAX_SAFE_INTEGER }]]) {
    await receive(items).expect(400)
  }
  await receive([bag], 'a'.repeat(121)).expect(400)
  const result = await receive([bag, { ...food, revision: 1 }]).expect(409)
  expect(result.body.data.id).toBe(food.id)
  expect(ledger()).toEqual([])
})

it('rolls back the first item, its subscribers and the inbox if a later ledger write fails', async () => {
  await watch()
  db.exec("CREATE TRIGGER no_food BEFORE INSERT ON stock_movements WHEN NEW.product_id='p-001' BEGIN SELECT RAISE(ABORT, 'rollback'); END;")
  await receive([bag, food]).expect(500)
  expect((await read()).list[0]).toMatchObject({ stock: 0, revision: 0 })
  expect(ledger()).toEqual([])
  expect(watchers()).toBe(1)
  expect(messages()).toBe(0)
})
