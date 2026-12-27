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

const message = { revision: 0, action: 'message', topic: '其他', content: '咨询内容' }
const queue = (query = {}) => request(app).get('/api/admin/support').query(query).set(admin)
for (const [kind, id] of [['order', 'order_001'], ['booking', 'booking_001']]) {
  it('keeps ' + kind + ' support private, preserves history and blocks stale actions', async () => {
    const path = '/support/' + kind + '/' + id
    const customer = '/api/user' + path
    const staff = '/api/admin' + path
    const write = body => request(app).post(customer).set(auth).send(body)
    const reply = body => request(app).post(staff).set(admin).send(body)
    const original = () => db.prepare('SELECT * FROM ' + kind + 's WHERE id=?').get(id)
    const before = original()
    await request(app).get(customer).expect(401)
    await request(app).post(staff).send(message).expect(401)
    await request(app).get(staff).set(admin).expect(404)
    await reply(message).expect(404)
    await request(app).get(customer).set(auth).expect('Cache-Control', 'no-store').expect(200)
    await write({ ...message, content: ' ' }).expect(400)
    await write({ ...message, content: 'a'.repeat(501) }).expect(400)
    await write({ ...message, topic: 'x' }).expect(400)
    const sent = await Promise.all([write(message), write(message)])
    expect(sent.map(res => res.status).sort()).toEqual([200, 409])
    const { list, counts } = (await queue({ status: 'waiting' })).body.data
    expect(counts.waiting).toBe(1)
    expect(list[0]).toMatchObject({ source: id, kind, topic: '其他' })
    expect(Object.keys(list[0]).sort()).toEqual(['kind', 'number', 'source', 'status', 'topic', 'updated_at'])
    const dashboard = (await request(app).get('/api/admin/dashboard').set(admin)).body.data
    expect(dashboard.counts.support).toBe(1)
    expect((await queue({ q: list[0].number.toLowerCase() })).body.data.list).toHaveLength(1)
    expect((await queue({ q: 'missing' })).body.data.list).toHaveLength(0)
    await reply({ action: 'close', revision: 1 }).expect(409)
    const response = (await reply({ ...message, revision: 1, content: '店员答复', author: 'customer' }).expect(200)).body.data
    expect(response).toMatchObject({ status: 'answered', revision: 2 })
    expect(response.messages[1]).toMatchObject({ author: 'staff', content: '店员答复' })
    const profile = (await request(app).get('/api/user/profile').set(auth)).body.data
    expect(profile.profile.support_answers).toBe(1)
    await write({ action: 'close', revision: 1 }).expect(409)
    await write({ action: 'close', revision: 2 }).expect(200)
    await reply({ ...message, revision: 3 }).expect(409)
    await write({ ...message, revision: 3 }).expect(409)
    const renewed = (await write({ ...message, action: 'reopen', revision: 3 }).expect(200)).body.data
    expect(renewed.status).toBe('waiting')
    expect(renewed.messages.map(row => row.action)).toEqual(['message', 'message', 'close', 'reopen'])
    expect(original()).toEqual(before)

    db.exec("INSERT INTO users(id,nickname,phone,avatar_url,member_level,points,created_at,updated_at) SELECT 'u_second',nickname,phone,avatar_url,member_level,points,created_at,updated_at FROM users WHERE id='u_demo_001'")
    db.exec("UPDATE user_sessions SET user_id='u_second'")
    await request(app).get(customer).set(auth).expect(404)
    await write({ ...message, revision: 4 }).expect(404)
    expect((await request(app).get('/api/user/support').set(auth)).body.data.counts.all).toBe(0)
    expect((await queue()).body.data.counts.all).toBe(1)
  })
}

it('paginates conversations and returns older messages without gaps', async () => {
  const path = '/api/user/support/order/order_001'
  for (let revision = 0; revision < 32; revision++) {
    await request(app).post(path).set(auth).send({ ...message, revision }).expect(200)
  }
  const page = (await request(app).get(path).set(auth)).body.data
  expect(page.more).toBe(true)
  expect(page.messages[0].seq).toBe(3)
  const history = (await request(app).get(path).query({ before: 3 }).set(auth)).body.data
  expect(history.messages.map(m => m.seq)).toEqual([1, 2])
  expect(history.more).toBe(false)
  await request(app).get(path).query({ before: -1 }).set(auth).expect(400)
  await queue({ status: 'none' }).expect(400)
  await queue({ page: 'NaN' }).expect(400)
  const sample = db.prepare("SELECT * FROM orders WHERE id='order_001'").get()
  const insert = db.prepare('INSERT INTO orders VALUES (' + Object.keys(sample).map(key => '@' + key).join(',') + ')')
  for (let i = 0; i < 12; i++) {
    insert.run({ ...sample, id: 'other' + i, order_no: 'support' + i })
    await request(app).post('/api/user/support/order/other' + i).set(auth).send(message).expect(200)
  }
  const first = (await queue()).body.data
  const last = (await queue({ page: '2' })).body.data
  expect(first.pages).toBe(2)
  expect(last.list).toHaveLength(1)
  expect(new Set([...first.list, ...last.list].map(row => row.source)).size).toBe(13)
})
