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

const path = '/api/admin/products/p-008/inventory'
const read = async (query = {}) => (await request(app).get(path).set(admin).query(query)
  .expect(200).expect('Cache-Control', 'no-store')).body.data
const adjust = data => request(app).post(path).set(admin).send(data)
const receive = { kind: 'receive', revision: 0, quantity: 4 }

it('protects adjustments, rejects stale submissions and notifies outstanding watchers exactly once', async () => {
  await request(app).get(path).set(auth).expect(401)
  await request(app).post(path).send(receive).expect(401)
  await request(app).get('/api/admin/products/nope/inventory').set(admin).expect(404)
  await request(app).put('/api/user/inbox/watches/p-008').set(auth).expect(200)
  expect(await read()).toMatchObject({ item: { stock: 0, waiting_count: 1 }, list: [] })
  const results = await Promise.all([adjust(receive), adjust(receive)])
  expect(results.map(r => r.status).sort()).toEqual([200, 409])
  expect(await read()).toMatchObject({
    item: { stock: 4, stock_status: 'inStock', revision: 1, waiting_count: 0 },
    list: [{ previous: 0, balance: 4, kind: 'receive' }]
  })
  expect(db.prepare("SELECT COUNT(*) AS n FROM inbox WHERE event='product.restock'").get().n).toBe(1)
})

it('records counted balances separately from losses and requires an explanation', async () => {
  for (const invalid of [
    { revision: undefined }, { quantity: '1' }, { quantity: 0 }, { quantity: 1.5 }, { quantity: -1 },
    { kind: 'cancel' }, { kind: 'loss', note: '破损' }, { kind: 'count', note: ' ' }, { note: '补'.repeat(121) }
  ]) await adjust({ ...receive, ...invalid }).expect(400)
  expect((await read()).list).toEqual([])
  await adjust(receive).expect(200)
  await adjust({ kind: 'loss', revision: 1, quantity: 1 }).expect(400)
  await adjust({ kind: 'loss', revision: 1, quantity: 1, note: ' 破损 ' }).expect(200)
  await adjust({ kind: 'count', revision: 2, quantity: 3, note: '一致' }).expect(400)
  await adjust({ kind: 'count', revision: 2, quantity: 0, note: '月末盘点' }).expect(200)
  expect(await read()).toMatchObject({
    item: { stock: 0, stock_status: 'soldOut', revision: 3 },
    list: [{ previous: 3, balance: 0 }, { previous: 4, balance: 3, note: '破损' }, { balance: 4 }]
  })
})

it('keeps withheld items off sale, logs catalog edits, and paginates without repeating new entries', async () => {
  const item = (await request(app).get('/api/admin/products').set(admin)).body.data.list.find(p => p.id === 'p-008')
  await request(app).put('/api/admin/products/p-008').set(admin).send({ ...item, stock: 6, stock_status: 'soldOut' }).expect(200)
  for (let revision = 1; revision <= 12; revision++) await adjust({ ...receive, revision }).expect(200)
  const data = await read()
  expect(data.item).toMatchObject({ stock: 54, stock_status: 'soldOut' })
  expect(data.list).toHaveLength(12)
  expect(data.more).toBe(true)
  await adjust({ ...receive, revision: 13 }).expect(200)
  expect(await read({ before: data.list.at(-1).id })).toMatchObject({ more: false, list: [{ kind: 'edit', previous: 0, balance: 6 }] })
  await request(app).get(path + '?before=0').set(admin).expect(400)
})

it('rolls back stock, watchers and notifications when the ledger write fails', async () => {
  await request(app).put('/api/user/inbox/watches/p-008').set(auth).expect(200)
  db.exec("CREATE TRIGGER test_failure BEFORE INSERT ON stock_movements BEGIN SELECT RAISE(ABORT, 'rollback'); END;")
  await adjust(receive).expect(500)
  expect(await read()).toMatchObject({ item: { stock: 0, waiting_count: 1, revision: 0 }, list: [] })
  expect(db.prepare('SELECT COUNT(*) AS n FROM inbox').get().n).toBe(0)
})
