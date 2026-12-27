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

  return { app, db, authHeader: createDemoUserAuthHeader(db) }
}

describe('user profile, address, and pet apis', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()()
    }
  })

  it('reports open tasks and only credits completed coupon discounts, including free services', async () => {
    const { app, authHeader, db } = createSeededApp(cleanups)
    const load = async () => (await request(app).get('/api/user/profile').set(authHeader).expect(200)).body.data.profile
    db.exec(`
      UPDATE orders SET status='pendingReceipt', discount_amount=18, coupon_name_snapshot='旧券';
      UPDATE bookings SET status='pendingService', discount_amount=30, payable_amount=0;
    `)
    expect((await load()).stats).toMatchObject({ pending_receipt: 1, pending_service: 1, saved_amount: 0 })
    db.exec("UPDATE orders SET status='completed'; UPDATE bookings SET status='completed'")
    const summary = await load()
    expect(summary.stats).toMatchObject({ product_savings: 18, service_savings: 30, saved_amount: 48 })
    expect(summary.recent_savings).toHaveLength(2)
    expect(summary.recent_savings).toContainEqual(expect.objectContaining({ kind: 'product', name: '旧券', amount: 18 }))
    db.exec("UPDATE orders SET status='cancelled'; UPDATE bookings SET status='cancelled'")
    expect((await load()).stats).toMatchObject({ order_count: 0, service_count: 0, saved_amount: 0 })
  })

  it('returns a readable avatar URL only after the image is stored', async () => {
    const { app, authHeader } = createSeededApp(cleanups)
    const image = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
    const upload = bytes => request(app).post('/api/user/uploads/images').set(authHeader)
      .attach('file', bytes, { filename: 'avatar.gif', contentType: 'image/gif' })
    expect((await upload(Buffer.from('wrong format'))).status).toBe(400)
    const result = await upload(image)
    expect(result.status).toBe(200)
    expect(result.body.data.file.url).toMatch(/\.gif$/)
    expect((await request(app).get(result.body.data.file.url)).body).toEqual(image)
  })

  it('remembers an owned active pet across sessions and clears the preference on archive or removal', async () => {
    const { app, authHeader, db } = createSeededApp(cleanups)
    const choose = (pet_id, previous) => request(app).put('/api/user/pets/preferred').set(authHeader).send({ pet_id, previous })
    const preference = async () => (await request(app).get('/api/auth/session').set(authHeader).expect(200)).body.data.preferred_pet
    expect(await preference()).toBeNull()
    await choose('unknown', null).expect(404)
    await choose('pet_001', null).expect(200)
    await choose('pet_001', null).expect(200)
    await choose('pet_002', null).expect(409)
    migrate(db)
    expect(await preference()).toEqual({ id: 'pet_001', type: 'cat' })
    await choose('pet_002', 'pet_001').expect(200)
    await request(app).put('/api/user/pets/pet_002/archive').set(authHeader).send({ revision: 0, archived: true }).expect(200)
    expect(await preference()).toBeNull()
    await choose('pet_002', null).expect(404)
    await request(app).put('/api/user/pets/pet_002/archive').set(authHeader).send({ revision: 1, archived: false }).expect(200)
    expect(await preference()).toBeNull()
    await choose('pet_002', null).expect(200)
    await choose(null, 'pet_002').expect(200)
    expect(await preference()).toBeNull()
    await choose('pet_002', null).expect(200)
    await request(app).delete('/api/user/pets/pet_002').set(authHeader).send({ revision: 2 }).expect(200)
    expect(await preference()).toBeNull()
  })

  it('does not let a stale editor replace newer member details', async () => {
    const { app, authHeader } = createSeededApp(cleanups)
    const load = async () => (await request(app).get('/api/user/profile').set(authHeader)).body.data.profile
    const initial = await load()
    const change = values => request(app).put('/api/user/profile').set(authHeader).send({ ...initial, ...values })
    await change({ nickname: '慢'.repeat(41) }).expect(400)
    expect((await change({ nickname: '小七' }).expect(200)).body.data.profile.revision).toBe(initial.revision + 1)
    await change({ nickname: '另一个窗口' }).expect(409)
    expect((await load()).nickname).toBe('小七')
  })

  it('returns the fixed demo user profile', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const response = await request(app).get('/api/user/profile').set(authHeader)

    expect(response.status).toBe(200)
    expect(response.body.data.profile.id).toBe('u_demo_001')
    expect(response.body.data.profile.nickname).toBe('拾柒')
  })

  it('allows empty labels and rejects bad contact data before switching defaults', async () => {
    const { app, authHeader, db } = createSeededApp(cleanups)
    const url = '/api/user/addresses'
    const create = data => request(app).post(url).set(authHeader).send(data)
    const { id, ...payload } = (await request(app).get(url).set(authHeader)).body.data.list[0]
    await create({ ...payload, receiver_phone: 'not a number' }).expect(400)
    await create({ ...payload, detail_address: '长'.repeat(201) }).expect(400)
    expect(db.prepare('SELECT id FROM addresses WHERE is_default = 1').get().id).toBe(id)
    const result = await create({ ...payload, tag: '  ', receiver_phone: '025-1234 5678' }).expect(201)
    expect(result.body.data.item).toMatchObject({ tag: '', revision: 0, receiver_phone: '02512345678' })
  })

  it('rejects stale writes, including default changes, and promotes a remaining address on removal', async () => {
    const { app, authHeader } = createSeededApp(cleanups)
    const url = '/api/user/addresses'
    const list = async () => (await request(app).get(url).set(authHeader)).body.data.list
    const update = row => request(app).put(url + '/' + row.id).set(authHeader).send(row)
    const remove = row => request(app).delete(url + '/' + row.id).set(authHeader).send({ revision: row.revision })
    const [first] = await list()
    const second = (await request(app).post(url).set(authHeader).send({ ...first, tag: '新地址' })).body.data.item
    await update(first).expect(409)
    await remove(first).expect(409)
    const changed = (await update({ ...second, detail_address: '一号楼', is_default: false }).expect(200)).body.data.item
    expect(changed).toMatchObject({ revision: 1, is_default: true })
    await update(second).expect(409)
    await remove(second).expect(409)
    await remove(changed).expect(200)
    const remaining = await list()
    expect(remaining).toEqual([expect.objectContaining({ id: first.id, revision: 2, is_default: true })])
  })

  it('clears the previous default address when creating a new default one', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const createResponse = await request(app).post('/api/user/addresses').set(authHeader).send({
      receiver_name: '拾柒',
      receiver_phone: '13527882788',
      region: '上海市 徐汇区 龙华街道',
      detail_address: '龙华中路 298 号某写字楼 18F',
      tag: '公司',
      is_default: true
    })

    expect(createResponse.status).toBe(201)

    const listResponse = await request(app).get('/api/user/addresses').set(authHeader)
    const defaultAddresses = listResponse.body.data.list.filter((item) => item.is_default)

    expect(defaultAddresses).toHaveLength(1)
    expect(defaultAddresses[0].detail_address).toContain('龙华中路 298 号某写字楼 18F')
  })

  it('switches the default address when updating an existing record', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const createResponse = await request(app).post('/api/user/addresses').set(authHeader).send({
      receiver_name: '拾柒',
      receiver_phone: '13527882788',
      region: '上海市 徐汇区 龙华街道',
      detail_address: '龙华中路 298 号某写字楼 18F',
      tag: '公司',
      is_default: false
    })

    const addressId = createResponse.body.data.item.id

    const updateResponse = await request(app).put(`/api/user/addresses/${addressId}`).set(authHeader).send({
      receiver_name: '拾柒',
      receiver_phone: '13527882788',
      region: '上海市 徐汇区 龙华街道',
      detail_address: '龙华中路 298 号某写字楼 18F',
      tag: '公司',
      is_default: true
    })

    expect(updateResponse.status).toBe(200)

    const listResponse = await request(app).get('/api/user/addresses').set(authHeader)
    const defaultAddresses = listResponse.body.data.list.filter((item) => item.is_default)

    expect(defaultAddresses).toHaveLength(1)
    expect(defaultAddresses[0].id).toBe(addressId)
  })

  it('creates, updates, and deletes pets with array fields preserved', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const createResponse = await request(app).post('/api/user/pets').set(authHeader).send({
      name: 'Mocha',
      type: 'dog',
      breed: '比熊犬',
      gender: 'male',
      birthday: '2022-02-14',
      weight: 6.5,
      neutered: false,
      allergies: ['鸡肉', '谷物'],
      preferences: ['精致美容', '短期寄养'],
      avatar_url: 'https://images.unsplash.com/photo-1583337130417-3346a1be7dee?auto=format&fit=crop&w=240&q=70',
      color: '#B58463'
    })

    expect(createResponse.status).toBe(201)
    expect(createResponse.body.data.item.allergies).toEqual(['鸡肉', '谷物'])

    const petId = createResponse.body.data.item.id

    const updateResponse = await request(app).put(`/api/user/pets/${petId}`).set(authHeader).send({
      name: 'Mocha',
      type: 'dog',
      breed: '比熊犬',
      gender: 'male',
      birthday: '2022-02-14',
      weight: 6.8,
      neutered: true,
      allergies: [],
      preferences: ['短期寄养'],
      avatar_url: 'https://images.unsplash.com/photo-1583337130417-3346a1be7dee?auto=format&fit=crop&w=240&q=70',
      color: '#B58463'
    })

    expect(updateResponse.status).toBe(200)
    expect(updateResponse.body.data.item.neutered).toBe(true)
    expect(updateResponse.body.data.item.preferences).toEqual(['短期寄养'])

    const deleteResponse = await request(app).delete(`/api/user/pets/${petId}`).set(authHeader)
    expect(deleteResponse.status).toBe(200)

    const listResponse = await request(app).get('/api/user/pets').set(authHeader)
    expect(listResponse.body.data.list.map((item) => item.id)).not.toContain(petId)
  })
})
