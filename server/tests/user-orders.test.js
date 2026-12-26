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

async function addProductToCart(app, authHeader, payload) {
  const response = await request(app).post('/api/user/cart/items').set(authHeader).send(payload)
  expect(response.status).toBe(200)
  return response.body.data.item
}

describe('user order apis', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()()
    }
  })

  it('rejects a changed destination or charge before consuming stock and accepts a confirmed retry', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)
    const product = () => db.prepare("SELECT stock, member_price FROM products WHERE id = 'p-002'").get()
    const before = product()
    const destination = () => db.prepare("SELECT receiver_name, receiver_phone, region, detail_address FROM addresses WHERE id = 'addr_001'").get()
    const count = () => db.prepare('SELECT COUNT(*) AS n FROM orders').get().n
    const originalCount = count()
    const confirmation = { ...destination(), shipping: 12, discount: 0, payable: before.member_price + 12 }
    const submit = data => request(app).post('/api/user/orders').set(authHeader).send({
      address_id: 'addr_001', request_id: 'same-intent',
      direct_item: { product_id: 'p-002', options: ['120g'], quantity: 1, unit_price: before.member_price },
      confirmation: data
    })
    for (const data of [null, {}, { ...confirmation, payable: 0 }, { ...confirmation, discount: 5 }]) {
      expect((await submit(data)).body.code).toBe(40910)
    }
    db.prepare("UPDATE addresses SET detail_address = '新地址' WHERE id = 'addr_001'").run()
    expect((await submit(confirmation)).body.code).toBe(40910)
    expect(product()).toEqual(before)
    expect(count()).toBe(originalCount)
    const result = await submit({ ...confirmation, ...destination() })
    expect(result.status).toBe(201)
    expect((await submit(confirmation)).body.data.order.id).toBe(result.body.data.order.id)
    expect(count()).toBe(originalCount + 1)
    expect(product().stock).toBe(before.stock - 1)
  })

  it('creates an order from selected valid cart items and persists order snapshots', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)

    await addProductToCart(app, authHeader, {
      product_id: 'p-002',
      spec_key: '120g',
      spec_label: '120g',
      quantity: 2
    })

    const createResponse = await request(app).post('/api/user/orders').set(authHeader).send({
      address_id: 'addr_001',
      remark: '工作日请放前台'
    })

    expect(createResponse.status).toBe(201)
    expect(createResponse.body.data.order.status).toBe('pendingShipment')
    expect(createResponse.body.data.order.status_label).toBe('待发货')
    expect(createResponse.body.data.order.total_amount).toBe(352)
    expect(createResponse.body.data.order.receiver_name_snapshot).toBe('拾柒')
    expect(createResponse.body.data.order.items).toHaveLength(2)
    expect(createResponse.body.data.order.items.map((item) => item.product_title_snapshot).sort()).toEqual([
      '冻干鸡肉小食',
      '鲜肉全价猫粮'
    ])

    const createdOrder = db
      .prepare(
        `
          SELECT status, status_label, total_amount, receiver_region_snapshot, receiver_address_snapshot
          FROM orders
          WHERE id = ?
        `
      )
      .get(createResponse.body.data.order.id)

    expect(createdOrder).toEqual({
      status: 'pendingShipment',
      status_label: '待发货',
      total_amount: 352,
      receiver_region_snapshot: '上海市 静安区 南京西路街道',
      receiver_address_snapshot: '梅园里小区 12 号 3B 室'
    })

    const orderItems = db
      .prepare(
        `
          SELECT product_id, spec_label_snapshot, unit_price_snapshot, quantity, line_total
          FROM order_items
          WHERE order_id = ?
          ORDER BY id ASC
        `
      )
      .all(createResponse.body.data.order.id)

    expect([...orderItems].sort((a, b) => a.product_id.localeCompare(b.product_id))).toEqual([
      {
        product_id: 'p-001',
        spec_label_snapshot: '3kg · 鸡肉',
        unit_price_snapshot: 248,
        quantity: 1,
        line_total: 248
      },
      {
        product_id: 'p-002',
        spec_label_snapshot: '120g',
        unit_price_snapshot: 52,
        quantity: 2,
        line_total: 104
      }
    ])

    expect(db.prepare('SELECT stock FROM products WHERE id = ?').get('p-001').stock).toBe(47)
    expect(db.prepare('SELECT stock FROM products WHERE id = ?').get('p-002').stock).toBe(118)

    const cartRows = db
      .prepare('SELECT id, product_id FROM cart_items WHERE user_id = ? ORDER BY id ASC')
      .all('u_demo_001')

    expect(cartRows).toEqual([{ id: 'ci_002', product_id: 'p-008' }])
  })

  it('lists orders and returns order detail with item snapshots', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const listResponse = await request(app).get('/api/user/orders').set(authHeader)

    expect(listResponse.status).toBe(200)
    expect(listResponse.body.data.list).toHaveLength(1)
    expect(listResponse.body.data.list[0]).toMatchObject({
      id: 'order_001',
      order_no: 'PO20260402013',
      status: 'completed',
      status_label: '已完成',
      total_amount: 248,
      item_count: 1
    })
    expect(listResponse.body.data.list[0].items).toHaveLength(1)

    const detailResponse = await request(app).get('/api/user/orders/order_001').set(authHeader)

    expect(detailResponse.status).toBe(200)
    expect(detailResponse.body.data.order).toMatchObject({
      id: 'order_001',
      receiver_name_snapshot: '拾柒',
      receiver_phone_snapshot: '13527882788',
      receiver_region_snapshot: '上海市 静安区 南京西路街道',
      receiver_address_snapshot: '梅园里小区 12 号 3B 室',
      remark: '工作日请放前台'
    })
    expect(detailResponse.body.data.order.items).toEqual([
      expect.objectContaining({
        product_id: 'p-001',
        product_title_snapshot: '鲜肉全价猫粮',
        spec_label_snapshot: '3kg · 鸡肉',
        unit_price_snapshot: 248,
        quantity: 1,
        line_total: 248
      })
    ])
  })

  it('returns 409 and leaves data unchanged when selected cart quantity exceeds stock', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)

    const updateResponse = await request(app).put('/api/user/cart/items/ci_001').set(authHeader).send({
      quantity: 48,
      selected: true
    })

    expect(updateResponse.status).toBe(200)
    // Another sale after editing the cart reduces the remaining inventory.
    db.prepare("UPDATE products SET stock=47 WHERE id='p-001'").run()

    const createResponse = await request(app).post('/api/user/orders').set(authHeader).send({
      address_id: 'addr_001',
      remark: '库存不足测试'
    })

    expect(createResponse.status).toBe(409)
    expect(createResponse.body.message).toBe('product stock is insufficient')
    expect(db.prepare('SELECT COUNT(*) AS count FROM orders').get().count).toBe(1)
    expect(db.prepare('SELECT stock FROM products WHERE id = ?').get('p-001').stock).toBe(47)
    expect(db.prepare('SELECT quantity FROM cart_items WHERE id = ?').get('ci_001').quantity).toBe(48)
  })

  it('returns 409 when combined selected specs of the same product exceed stock', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)

    const updateResponse = await request(app).put('/api/user/cart/items/ci_001').set(authHeader).send({
      quantity: 30,
      selected: true
    })

    expect(updateResponse.status).toBe(200)

    await addProductToCart(app, authHeader, {
      product_id: 'p-001',
      spec_key: '6kg|牛肉',
      spec_label: '6kg · 牛肉',
      quantity: 19
    })

    const createResponse = await request(app).post('/api/user/orders').set(authHeader).send({
      address_id: 'addr_001',
      remark: '组合规格库存测试'
    })

    expect(createResponse.status).toBe(409)
    expect(createResponse.body.message).toBe('product stock is insufficient')
    expect(db.prepare('SELECT COUNT(*) AS count FROM orders').get().count).toBe(1)
    expect(db.prepare('SELECT stock FROM products WHERE id = ?').get('p-001').stock).toBe(48)
  })

  it('cancels a pending shipment order and restores product stock', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)

    const createResponse = await request(app).post('/api/user/orders').set(authHeader).send({
      address_id: 'addr_001',
      remark: '请在周末配送'
    })

    expect(createResponse.status).toBe(201)

    const cancelResponse = await request(app)
      .post(`/api/user/orders/${createResponse.body.data.order.id}/cancel`)
      .set(authHeader)

    expect(cancelResponse.status).toBe(200)
    expect(cancelResponse.body.data.order.status).toBe('cancelled')
    expect(cancelResponse.body.data.order.status_label).toBe('已取消')
    expect(db.prepare('SELECT stock FROM products WHERE id = ?').get('p-001').stock).toBe(48)

    const detailResponse = await request(app)
      .get(`/api/user/orders/${createResponse.body.data.order.id}`)
      .set(authHeader)

    expect(detailResponse.status).toBe(200)
    expect(detailResponse.body.data.order.status).toBe('cancelled')
  })

  it('buys only the requested item and replays a retry without consuming stock or coupons twice', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)
    const cart = () => db.prepare('SELECT * FROM cart_items ORDER BY id').all()
    const before = cart()
    const body = {
      address_id: 'addr_001', coupon_id: 'uc_demo_001', request_id: 'one-checkout',
      direct_item: { product_id: 'p-002', options: ['120g'], quantity: 4, unit_price: 52 }
    }
    const submit = () => request(app).post('/api/user/orders').set(authHeader).send(body).expect(201)
    const order = (await submit()).body.data.order
    expect(order).toMatchObject({ subtotal_amount: 208, payable_amount: 185, discount_amount: 35 })
    expect(order.items).toEqual([expect.objectContaining({
      product_id: 'p-002', spec_label_snapshot: '120g', quantity: 4
    })])
    expect((await submit()).body.data.order.id).toBe(order.id)
    expect(cart()).toEqual(before)
    expect(db.prepare("SELECT stock FROM products WHERE id = 'p-002'").get().stock).toBe(116)
    await request(app).post(`/api/user/orders/${order.id}/cancel`).set(authHeader).expect(200)
    expect(db.prepare("SELECT stock FROM products WHERE id = 'p-002'").get().stock).toBe(120)
  })

  it('rejects stale or malformed direct selections without switching to the cart', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)
    const item = { product_id: 'p-001', quantity: 1, options: ['3kg', '鸡肉'] }
    for (const [direct_item, status] of [
      [null, 400], [{ ...item, quantity: 1.5 }, 400], [{ ...item, quantity: 0 }, 400],
      [{ ...item, quantity: 49 }, 409], [{ ...item, options: ['3kg'] }, 409],
      [{ ...item, options: ['3kg', '已下架'] }, 409], [{ ...item, unit_price: 1 }, 409]
    ]) {
      await request(app).post('/api/user/orders').set(authHeader)
        .send({ address_id: 'addr_001', direct_item }).expect(status)
    }
    await request(app).post('/api/user/orders').set(authHeader)
      .send({ address_id: 'addr_001', cart_items: [{ id: 'ci_001', quantity: 2, unit_price: 248 }] }).expect(409)
    expect(db.prepare('SELECT COUNT(*) AS count FROM orders').get().count).toBe(1)
    expect(db.prepare("SELECT stock FROM products WHERE id = 'p-001'").get().stock).toBe(48)
  })

  it('deducts all variants from shared stock and restores the exact total on cancellation', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)
    const second = await addProductToCart(app, authHeader, {
      product_id: 'p-001', spec_key: '6kg|牛肉', spec_label: '6kg · 牛肉', quantity: 2
    })
    const body = {
      address_id: 'addr_001', request_id: 'two-variants',
      cart_items: [
        { id: 'ci_001', quantity: 1, unit_price: 248 },
        { id: second.id, quantity: 2, unit_price: 248 }
      ]
    }
    const submit = () => request(app).post('/api/user/orders').set(authHeader).send(body).expect(201)
    const order = (await submit()).body.data.order
    expect((await submit()).body.data.order.id).toBe(order.id)
    const stock = () => db.prepare("SELECT stock FROM products WHERE id = 'p-001'").get().stock
    expect(stock()).toBe(45)
    await request(app).post(`/api/user/orders/${order.id}/cancel`).set(authHeader).expect(200)
    expect(stock()).toBe(48)
    expect(db.prepare('SELECT kind,previous,balance FROM stock_movements WHERE order_id=? ORDER BY id').all(order.id))
      .toEqual([{ kind: 'sale', previous: 48, balance: 45 }, { kind: 'cancel', previous: 45, balance: 48 }])
  })
})
