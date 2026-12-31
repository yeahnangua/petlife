import { beforeEach, afterEach, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { createTestContext } from './helpers/createTestContext.js'
import { listReturns, returnDetail, returnItem, updateReturn } from '../src/services/productReturns.js'
import { migrate } from '../src/db/migrate.js'

let ctx, app, db, customer, staff
const userPath = '/api/user/returns'
const adminPath = '/api/admin/returns'
const item = 'order_item_001'
const itemPath = userPath + '/items/' + item
const form = { previous: 0, reason: '商品破损', quantity: 1, note: '包装破损' }
const apply = (body = form) => request(app).post(itemPath).set(customer).send(body)
const write = (id, client, action, revision, fields = {}) =>
  request(app).post((client === staff ? adminPath : userPath) + '/' + id).set(client)
    .send({ action, revision, note: '已核对商品', ...fields })
const stock = () => db.prepare("SELECT stock FROM products WHERE id='p-001'").get().stock
const counts = async () => (await request(app).get('/api/admin/dashboard').set(staff).expect(200)).body.data.counts

beforeEach(() => {
  ctx = createTestContext()
  app = createApp({ ...ctx, demoLoginEnabled: true })
  db = app.locals.db
  customer = createDemoUserAuthHeader(db)
  staff = { 'x-admin-key': ctx.adminKey }
})
afterEach(() => {
  db.close()
  ctx.cleanup()
})

it('checks ownership, completed purchases, quantities and reasons before opening a case', async () => {
  await request(app).get(itemPath).expect(401)
  await request(app).get(adminPath).expect(401)
  expect(() => returnItem(db, 'unrelated', item)).toThrow('未找到')
  for (const change of [{ reason: '无效' }, { reason: '其他', note: ' ' }, { quantity: 2 }, { quantity: 0.5 }, { note: '字'.repeat(501) }]) {
    await apply({ ...form, ...change }).expect(400)
  }
  db.exec("UPDATE orders SET status='pendingReceipt' WHERE id='order_001'")
  await apply().expect(409)
  expect((await counts()).returns).toBe(0)
})

it('keeps return history private and prevents duplicates, stale decisions and out-of-order handoffs', async () => {
  const results = await Promise.all([apply(), apply()])
  expect(results.map(result => result.status).sort()).toEqual([201, 409])
  const { id } = results.find(result => result.status === 201).body.data
  const other = { user: 'unrelated' }
  expect(listReturns(db, other, {}).list).toEqual([])
  expect(() => returnDetail(db, other, id)).toThrow('未找到')
  expect(() => updateReturn(db, other, id, { action: 'withdrawn', revision: 1 })).toThrow('未找到')
  expect((await counts()).returns).toBe(1)
  const queue = (await request(app).get(adminPath).set(staff).query({ filter: 'mine', q: '猫粮' }).expect(200)).body.data
  expect(queue.counts).toMatchObject({ mine: 1, other: 0, all: 1 })
  expect(queue.list[0]).not.toHaveProperty('events')
  expect(queue.list[0]).not.toHaveProperty('user_id')
  await write(id, customer, 'approved', 1, { staff: true }).expect(409)
  await write(id, staff, 'received', 1).expect(409)
  await write(id, staff, 'approved', 1, { note: '' }).expect(400)
  await write(id, staff, 'approved', 1).expect(200)
  await write(id, customer, 'withdrawn', 1).expect(409)
  const tasks = async () => (await request(app).get('/api/user/inbox/summary').set(customer).expect(200)).body.data.tasks
  expect((await tasks()).returns).toEqual({ id, count: 1 })
  await write(id, staff, 'rejected', 1).expect(409)
  expect((await counts()).returns).toBe(0)
  await write(id, customer, 'sent', 2, { restocked: 1 }).expect(400)
  await write(id, customer, 'sent', 2).expect(200)
  expect((await tasks()).returns).toBeNull()
  await write(id, customer, 'withdrawn', 3).expect(409)
  expect((await counts()).returns).toBe(1)
})

it('limits partial returns across cases and commits intake, notification and inventory exactly once', async () => {
  db.exec("UPDATE order_items SET quantity=3 WHERE id='order_item_001'")
  const original = stock()
  const order = () => db.prepare("SELECT * FROM orders WHERE id='order_001'").get()
  const snapshot = order()
  const { id } = (await apply({ ...form, quantity: 2 }).expect(201)).body.data
  await write(id, staff, 'approved', 1).expect(200)
  await write(id, customer, 'sent', 2).expect(200)
  await write(id, staff, 'received', 3, { restocked: 3 }).expect(400)
  const receive = () => write(id, staff, 'received', 3, { restocked: 1 })
  expect((await Promise.all([receive(), receive()])).map(res => res.status).sort()).toEqual([200, 409])
  expect(stock()).toBe(original + 1)
  expect(order()).toEqual(snapshot)
  expect(db.prepare("SELECT note FROM stock_movements WHERE kind='receive'").all()).toEqual([{ note: expect.stringContaining('退货入库') }])
  expect(db.prepare("SELECT event,summary FROM inbox WHERE event LIKE 'return.%' ORDER BY id").all())
    .toEqual(['return.approved', 'return.received'].map(event => ({ event, summary: expect.not.stringContaining('已核对') })))
  migrate(db)
  const detail = (await request(app).get(userPath + '/' + id).set(customer).expect(200)).body.data
  expect(detail.events.map(event => event.status)).toEqual(['requested', 'approved', 'sent', 'received'])
  expect(detail).not.toHaveProperty('restocked')
  const summary = (await request(app).get('/api/user/orders/order_001').set(customer).expect(200)).body.data.order
  expect(summary.items[0].latest_return).toMatchObject({ id, status: 'received' })
  await apply({ ...form, previous: id, quantity: 2 }).expect(400)
  const fresh = (await apply({ ...form, previous: id }).expect(201)).body.data
  await write(fresh.id, staff, 'approved', 1).expect(200)
  await write(fresh.id, customer, 'sent', 2).expect(200)
  await write(fresh.id, staff, 'received', 3).expect(200)
  expect(stock()).toBe(original + 1)
  expect((await request(app).get(itemPath).set(customer)).body.data.available).toBe(0)
})

it('rolls back stock and receipt when a notification cannot be written', async () => {
  const { id } = (await apply()).body.data
  await write(id, staff, 'approved', 1).expect(200)
  await write(id, customer, 'sent', 2).expect(200)
  const original = stock()
  db.exec(`CREATE TRIGGER stop_return BEFORE INSERT ON inbox WHEN NEW.event='return.received'
    BEGIN SELECT RAISE(ABORT, 'notification failed'); END`)
  expect(() => updateReturn(db, { staff: true }, id, { revision: 3, action: 'received', note: '验收', restocked: 1 })).toThrow('notification failed')
  expect(stock()).toBe(original)
  expect(returnDetail(db, { staff: true }, id)).toMatchObject({ revision: 3, status: 'sent' })
})

it('allows a fresh request after withdrawal or rejection and pages the resolved cases', async () => {
  let previous = 0
  for (let index = 0; index < 13; index++) {
    const { id } = (await apply({ ...form, previous }).expect(201)).body.data
    if (index === 0) await write(id, staff, 'rejected', 1).expect(200)
    else await write(id, customer, 'withdrawn', 1).expect(200)
    previous = id
  }
  await apply().expect(409)
  const page = (await request(app).get(userPath + '?filter=closed&page=2').set(customer).expect(200)).body.data
  expect(page.counts.closed).toBe(13)
  expect(page.pages).toBe(2)
  expect(page.list).toHaveLength(1)
  expect(page.list[0].status).toBe('rejected')
})
