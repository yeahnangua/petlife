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

describe('cart apis', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()()
    }
  })

  it('merges quantity when adding the same product and spec key again', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const addResponse = await request(app).post('/api/user/cart/items').set(authHeader).send({
      product_id: 'p-001',
      spec_key: '3kg|鸡肉',
      spec_label: '3kg · 鸡肉',
      quantity: 2
    })

    expect(addResponse.status).toBe(200)
    expect(addResponse.body.data.item.quantity).toBe(3)

    const cartResponse = await request(app).get('/api/user/cart').set(authHeader)
    const duplicates = cartResponse.body.data.list.filter(
      (item) => item.productId === 'p-001' && item.specKey === '3kg|鸡肉'
    )

    expect(duplicates).toHaveLength(1)
    expect(duplicates[0].quantity).toBe(3)
  })

  it('marks sold out items as invalid when reading the cart', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const response = await request(app).get('/api/user/cart').set(authHeader)
    const invalidItem = response.body.data.list.find((item) => item.productId === 'p-008')

    expect(response.status).toBe(200)
    expect(invalidItem.isValid).toBe(false)
    expect(invalidItem.invalidReason).toBe('商品已售罄')
    expect(response.body.data.summary.invalidCount).toBe(1)
  })

  it('removes all invalid items in one operation', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const deleteResponse = await request(app).delete('/api/user/cart/invalid-items').set(authHeader)

    expect(deleteResponse.status).toBe(200)
    expect(deleteResponse.body.data.removedCount).toBe(1)

    const cartResponse = await request(app).get('/api/user/cart').set(authHeader)
    expect(cartResponse.body.data.list.every((item) => item.isValid)).toBe(true)
  })

  it('updates quantity and selected state for an existing cart item', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const cartResponse = await request(app).get('/api/user/cart').set(authHeader)
    const item = cartResponse.body.data.list.find((entry) => entry.productId === 'p-001')

    const updateResponse = await request(app).put(`/api/user/cart/items/${item.id}`).set(authHeader).send({
      quantity: 4,
      selected: false
    })

    expect(updateResponse.status).toBe(200)
    expect(updateResponse.body.data.item.quantity).toBe(4)
    expect(updateResponse.body.data.item.selected).toBe(false)

    const refreshedCart = await request(app).get('/api/user/cart').set(authHeader)
    expect(refreshedCart.body.data.summary.selectedCount).toBe(0)
    expect(refreshedCart.body.data.summary.totalAmount).toBe(0)
  })
  it('validates spec labels, quantity and merged stock, and excludes removed specs', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)
    const add = overrides => request(app).post('/api/user/cart/items').set(authHeader).send({
      product_id: 'p-001', spec_key: '3kg|鸡肉', spec_label: '3kg · 鸡肉', quantity: 1, ...overrides
    })
    await add({ quantity: '3.7' }).expect(400)
    await add({ quantity: 48 }).expect(409)
    await add({ spec_label: '6kg · 鸡肉' }).expect(409)
    await add({ spec_key: '9kg|鸡肉', spec_label: '9kg · 鸡肉' }).expect(409)
    db.prepare("UPDATE products SET specs_json = '[]' WHERE id='p-001'").run()
    const { body: { data } } = await request(app).get('/api/user/cart').set(authHeader).expect(200)
    const old = data.list.find(row => row.id === 'ci_001')
    expect(old).toMatchObject({ product: { id: 'p-001' }, quantity: 1, isValid: false, invalidReason: '原规格已更新，请重新选择' })
    expect(data.summary.selectedCount).toBe(0)
    await add({ spec_key: '默认规格', spec_label: '默认规格' }).expect(200)
  })
  const snapshot = item => ({
    id: item.id, spec_key: item.specKey, quantity: item.quantity, selected: item.selected
  })
  const changed = { quantity: 1, spec_key: '6kg|牛肉', spec_label: '6kg · 牛肉' }

  it('replaces specifications atomically and invalidates earlier checkout and edit requests', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)
    const read = async () => (await request(app).get('/api/user/cart').set(authHeader)).body.data.list
    const line = (await read()).find(row => row.id === 'ci_001')
    expect(line.canChangeSpec).toBe(true)
    expect(line.product.specs[0].options).toContain('6kg')
    const payload = { ...changed, expected: snapshot(line), merge: null }
    const change = body => request(app).put('/api/user/cart/items/ci_001/choice').set(authHeader).send(body)
    await change({ ...payload, spec_label: '6kg · 羊肉' }).expect(409)
    await change({ ...payload, quantity: 49 }).expect(409)
    await change(payload).expect(200)
    await change(payload).expect(409)
    const next = (await read()).find(row => row.productId === 'p-001')
    expect(next.specKey).toBe('6kg|牛肉')
    expect(next.id).not.toBe(line.id)
    await request(app).post('/api/user/orders').set(authHeader).send({
      address_id: 'addr_001', cart_items: [{ id: line.id, quantity: 1, unit_price: 248 }]
    }).expect(409)
    expect(db.prepare("SELECT stock FROM products WHERE id='p-001'").get().stock).toBe(48)
    db.exec("UPDATE products SET specs_json='[]' WHERE id='p-001'")
    const old = (await read()).find(row => row.productId === 'p-001')
    expect(old).toMatchObject({ isValid: false, canChangeSpec: true })
    const restored = await request(app).put('/api/user/cart/items/' + old.id + '/choice').set(authHeader)
      .send({ ...payload, spec_key: '默认规格', spec_label: '默认规格', expected: snapshot(old) }).expect(200)
    expect(restored.body.data.list.find(row => row.productId === 'p-001')).toMatchObject({ isValid: true, selected: true })
  })

  it('merges only the displayed target and rejects stock overflow or a changed destination', async () => {
    const { app, authHeader } = createSeededApp(cleanups)
    const read = async () => (await request(app).get('/api/user/cart').set(authHeader)).body.data.list
    const add = () => request(app).post('/api/user/cart/items').set(authHeader).send({ ...changed, product_id: 'p-001' })
    const change = body => request(app).put('/api/user/cart/items/ci_001/choice').set(authHeader).send(body)
    const expected = snapshot((await read()).find(row => row.id === 'ci_001'))
    await add().expect(200)
    await change({ ...changed, expected, merge: null }).expect(409)
    const merge = snapshot((await read()).find(row => row.specKey === changed.spec_key))
    await add().expect(200)
    const before = await read()
    await change({ ...changed, expected, merge }).expect(409)
    merge.quantity = 2
    await change({ ...changed, expected, merge, quantity: 47 }).expect(409)
    expect(await read()).toEqual(before)
    await change({ ...changed, expected, merge, quantity: 2 }).expect(200)
    const remaining = (await read()).filter(row => row.productId === 'p-001')
    expect(remaining).toHaveLength(1)
    expect(remaining[0]).toMatchObject({ specKey: changed.spec_key, quantity: 4, selected: true })
  })

  it('selects only valid lines, protects changed lines and validates stock at edit time', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)
    const read = async () => (await request(app).get('/api/user/cart').set(authHeader)).body.data.list
    const items = await read()
    const valid = items.filter(row => row.isValid).map(snapshot)
    const invalid = items.filter(row => !row.isValid)
    const change = (expected, selected) => request(app).put('/api/user/cart/selection').set(authHeader).send({ expected, selected })
    const path = '/api/user/cart/items/ci_001'
    await request(app).put(path).set(authHeader).send({ quantity: 49 }).expect(409)
    await change(valid, 'false').expect(400)
    await change(valid, false).expect(200)
    await change(valid, true).expect(409)
    await request(app).delete(path).set(authHeader).send({ expected: valid.find(row => row.id === 'ci_001') }).expect(409)
    expect((await read()).filter(row => !row.isValid)).toEqual(invalid)
    const unchecked = (await read()).filter(row => row.isValid).map(snapshot)
    await change(unchecked, true).expect(200)
    db.exec("UPDATE products SET stock=0 WHERE id='p-001'")
    await request(app).delete('/api/user/cart/invalid-items').set(authHeader)
      .send({ expected: invalid.map(snapshot) }).expect(409)
    expect((await read()).length).toBe(items.length)
  })
})
