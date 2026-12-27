import { beforeEach, afterEach, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { createTestContext } from './helpers/createTestContext.js'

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

const path = '/api/user/inbox'
const watch = path + '/watches/p-008'
const inbox = async (query = {}) => (await request(app).get(path).set(auth).query(query)
  .expect('Cache-Control', 'no-store').expect(200)).body.data

it('delivers stock notifications once per request after actual replenishment, and only after commit', async () => {
  await request(app).get(path).expect(401)
  await request(app).put(watch).expect(401)
  await request(app).put(path + '/watches/p-001').set(auth).expect(409)
  await request(app).put(path + '/watches/missing').set(auth).expect(404)
  await request(app).put(watch).set(auth).expect(200)
  await request(app).put(watch).set(auth).expect(200)
  const watchers = async () => (await request(app).get(path + '/watches').set(auth)).body.data.list
  expect(await watchers()).toHaveLength(1)
  const products = (await request(app).get('/api/admin/products').set(admin)).body.data.list
  expect(products.find(p => p.id === 'p-008').waiting_count).toBe(1)
  db.exec("UPDATE products SET stock=4,stock_status='soldOut' WHERE id='p-008'")
  expect((await inbox()).unread).toBe(0)
  db.exec("BEGIN; UPDATE products SET stock_status='inStock' WHERE id='p-008'; ROLLBACK")
  expect(await watchers()).toHaveLength(1)
  expect((await inbox()).unread).toBe(0)
  db.exec("UPDATE products SET stock_status='inStock' WHERE id='p-008'")
  expect(await watchers()).toHaveLength(0)
  db.exec("UPDATE products SET stock=0 WHERE id='p-008'")
  await request(app).put(watch).set(auth).expect(200)
  await request(app).delete(watch).set(auth).expect(200)
  db.exec("UPDATE products SET stock=1 WHERE id='p-008'")
  const data = await inbox()
  expect(data.unread).toBe(1)
  expect(data.list[0]).toMatchObject({ event: 'product.restock', source: 'p-008' })
})

it('keeps messages, subscriptions and read receipts scoped to the authenticated user', async () => {
  await request(app).put(watch).set(auth)
  db.exec("UPDATE orders SET status='pendingReceipt' WHERE id='order_001'")
  const { list } = await inbox()
  expect(list[0]).toMatchObject({ source: 'order_001', event: 'order.pendingReceipt' })
  db.exec("INSERT INTO users(id,nickname,phone,avatar_url,member_level,points,created_at,updated_at) SELECT 'u_second',nickname,phone,avatar_url,member_level,points,created_at,updated_at FROM users WHERE id='u_demo_001'")
  db.exec("UPDATE user_sessions SET user_id='u_second'")
  expect((await inbox({ user_id: 'u_demo_001' })).unread).toBe(0)
  expect((await request(app).get(watch).set(auth)).body.data.watching).toBe(false)
  await request(app).delete(watch).set(auth).expect(200)
  await request(app).post(path + '/read').set(auth).send({ through: list[0].id }).expect(404)
  db.exec("UPDATE user_sessions SET user_id='u_demo_001'")
  expect((await inbox()).unread).toBe(1)
  expect((await request(app).get(watch).set(auth)).body.data.watching).toBe(true)
})

it('preserves newer events while paging or marking all read and rejects malformed cursors', async () => {
  const read = body => request(app).post(path + '/read').set(auth).send(body)
  for (const body of [{}, { id: 0 }, { id: '1' }, { through: -2 }, { id: 1, through: 2 }]) await read(body).expect(400)
  await request(app).get(path).query({ before: 'bad' }).set(auth).expect(400)
  const insert = db.prepare("INSERT INTO inbox(user_id,event,source,summary) VALUES('u_demo_001', 'order.completed','order_001',?)")
  for (let i = 0; i < 23; i++) insert.run(String(i))
  const page = await inbox({ filter: 'unread' })
  expect(page.list).toHaveLength(20)
  insert.run('new')
  const next = await inbox({ before: page.before })
  expect(next.list.map(m => m.summary)).toEqual(['2', '1', '0'])
  await read({ id: next.list[0].id }).expect(200)
  await read({ id: next.list[0].id }).expect(200)
  expect((await inbox()).unread).toBe(23)
  await read({ through: page.latest }).expect(200)
  const unread = await inbox({ filter: 'unread' })
  expect(unread.unread).toBe(1)
  expect(unread.list[0].summary).toBe('new')
})

it('links staff replies, coupons, bookings and shipments without copying private message bodies', async () => {
  const root = '/support/booking/booking_001'
  const message = { revision: 0, action: 'message', topic: '其他', content: '私密问题' }
  await request(app).post('/api/user' + root).set(auth).send(message).expect(200)
  await request(app).post('/api/admin' + root).set(admin).send({ ...message, revision: 1, content: '私密答复' }).expect(200)
  await request(app).post('/api/admin/coupon-campaigns/coupon_cart_199_35/issue').set(admin).send({ user_id: 'u_demo_001' }).expect(201)
  db.exec("UPDATE bookings SET status='pendingService', booking_date='2030-01-01' WHERE id='booking_001'")
  db.exec("UPDATE bookings SET status='cancelled' WHERE id='booking_001'")
  db.exec("UPDATE orders SET status='pendingReceipt' WHERE id='order_001'")
  db.exec("UPDATE orders SET status='pendingReceipt' WHERE id='order_001'")
  const { list } = await inbox()
  expect(list.map(m => m.event)).toEqual(['order.pendingReceipt', 'booking.cancelled', 'booking.pendingService', 'coupon.issued', 'support.booking.message'])
  expect(JSON.stringify(list)).not.toContain('私密')
})
