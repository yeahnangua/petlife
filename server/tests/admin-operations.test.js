import { storeDay } from './helpers/dates.js'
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

describe('admin order and booking operations apis', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()()
    }
  })

  it('searches and pages both queues without disclosing unrelated personal data', async () => {
    const { app, ctx, db } = createSeededApp(cleanups)
    const get = (resource, query) => withAdminKey(ctx, request(app).get('/api/admin/' + resource)).query(query)
    for (const [resource, number] of [['orders', 'order_no'], ['bookings', 'booking_no']]) {
      const row = db.prepare('SELECT * FROM ' + resource).get()
      const add = db.prepare('INSERT INTO ' + resource + ' VALUES (' + Object.keys(row).map(key => '@' + key).join(',') + ')')
      for (let i = 0; i < 40; i++) add.run({ ...row, id: 'x' + i, [number]: 'TEST_' + i })
      const first = await get(resource, { page: 1, status: 'completed' })
      expect(first.body.data.pagination).toEqual({ page: 1, pageSize: 20, total: 41, totalPages: 3 })
      expect(first.body.data.list).toHaveLength(20)
      const last = await get(resource, { page: 99 })
      expect(last.body.data.pagination.page).toBe(3)
      expect(last.body.data.list).toHaveLength(1)
      const filtered = await get(resource, { q: 'test_31', pageSize: 10 })
      expect(filtered.body.data.list).toHaveLength(1)
      expect(filtered.body.data.list[0].id).toBe('x31')
      for (const field of ['contact_phone', 'note', 'remark', 'receiver_address_snapshot', 'receiver_phone_snapshot', 'items', 'user_id']) {
        expect(filtered.body.data.list[0]).not.toHaveProperty(field)
      }
      expect((await get(resource, { q: '%' })).body.data.list).toEqual([])
      expect((await get(resource, { q: 'x'.repeat(81) })).status).toBe(400)
      expect((await get(resource, { page: '2xx' })).status).toBe(400)
      expect((await get(resource, { pageSize: 101 })).status).toBe(400)
    }
    expect((await get('orders', { q: '猫粮' })).body.data.list).toMatchObject([{ id: 'order_001', item_count: 1 }])
    expect((await get('bookings', { q: '橘子' })).body.data.pagination.total).toBe(41)
  })

  it('lists orders and returns order detail for administrators', async () => {
    const { app, ctx } = createSeededApp(cleanups)

    const listResponse = await withAdminKey(ctx, request(app).get('/api/admin/orders'))

    expect(listResponse.status).toBe(200)
    expect(listResponse.body.data.list).toHaveLength(1)
    expect(listResponse.body.data.list[0]).toMatchObject({
      id: 'order_001',
      user_id: 'u_demo_001',
      status: 'completed',
      status_label: '已完成',
      total_amount: 248
    })

    const detailResponse = await withAdminKey(ctx, request(app).get('/api/admin/orders/order_001'))

    expect(detailResponse.status).toBe(200)
    expect(detailResponse.body.data.order).toMatchObject({
      id: 'order_001',
      order_no: 'PO20260402013',
      receiver_name_snapshot: '拾柒',
      receiver_phone_snapshot: '13527882788'
    })
    expect(detailResponse.body.data.order.items).toEqual([
      expect.objectContaining({
        product_id: 'p-001',
        product_title_snapshot: '鲜肉全价猫粮',
        quantity: 1
      })
    ])
  })

  it('reads pre-breakdown totals consistently across both clients without undoing full discounts', async () => {
    const { app, ctx, db, authHeader } = createSeededApp(cleanups)
    const read = async (kind, id) => {
      const admin = await withAdminKey(ctx, request(app).get('/api/admin/' + kind + 's/' + id))
      const shopper = await request(app).get('/api/user/' + kind + 's/' + id).set(authHeader)
      return [admin.body.data[kind], shopper.body.data[kind]]
    }
    for (const [kind, original] of [['order', 248], ['booking', 108]]) {
      const id = kind + '_001'
      for (const record of await read(kind, id)) {
        expect(record).toMatchObject({ subtotal_amount: original, payable_amount: original })
        if (kind === 'order') expect(record.shipping_fee).toBe(0)
      }
      db.prepare('UPDATE ' + kind + 's SET subtotal_amount=?, discount_amount=? WHERE id=?').run(original, original, id)
      for (const record of await read(kind, id)) {
        expect(record).toMatchObject({ subtotal_amount: original, payable_amount: 0, discount_amount: original })
      }
    }
  })

  it('records one shipment, rejects stale cancellation and completes on a verified receipt', async () => {
    const { app, ctx, db, authHeader } = createSeededApp(cleanups)
    const result = await request(app).post('/api/user/orders').set(authHeader).send({ address_id: 'addr_001' })
    const { id, payable_amount } = result.body.data.order
    const status = data => withAdminKey(ctx, request(app).post(`/api/admin/orders/${id}/status`).send(data))
    const receive = () => request(app).post(`/api/user/orders/${id}/receipt`).set(authHeader)
    const shipment = { status: 'pendingReceipt', carrier: '顺丰速运', tracking_no: 'SF123456789' }
    expect((await receive()).status).toBe(409)
    expect((await status({ ...shipment, tracking_no: '' })).status).toBe(400)
    expect((await status({ ...shipment, carrier: ' ' })).status).toBe(400)
    expect((await status(shipment)).body.data.order).toMatchObject({ ...shipment, payable_amount, status_label: '待收货' })
    expect((await status(shipment)).status).toBe(200)
    expect((await status({ ...shipment, tracking_no: 'OTHER99' })).status).toBe(409)
    expect((await status({ status: 'cancelled' })).status).toBe(409)
    expect((await request(app).post(`/api/user/orders/${id}/cancel`).set(authHeader)).status).toBe(409)

    const listed = (await request(app).get('/api/user/orders').set(authHeader)).body.data.list.find(row => row.id === id)
    expect(listed).toMatchObject(shipment)
    expect(listed.user_id).toBeUndefined()
    expect(listed.shipped_at).toBeTruthy()
    expect(listed.items.length).toBeGreaterThan(0)
    const receipt = (await receive()).body.data.order
    expect(receipt.status).toBe('completed')
    expect(receipt.received_at).toBeTruthy()
    expect((await receive()).body.data.order).toEqual(receipt)
    expect((await status(shipment)).status).toBe(409)
    expect(db.prepare('SELECT stock FROM products WHERE id = ?').get('p-001').stock).toBe(47)
    expect((await request(app).post('/api/user/orders/order_001/receipt').set(authHeader)).status).toBe(409)
    expect((await request(app).post('/api/user/orders/unknown/receipt').set(authHeader)).status).toBe(404)
  })

  it('lists bookings and returns booking detail for administrators', async () => {
    const { app, ctx } = createSeededApp(cleanups)

    const listResponse = await withAdminKey(ctx, request(app).get('/api/admin/bookings'))

    expect(listResponse.status).toBe(200)
    expect(listResponse.body.data.list).toHaveLength(1)
    expect(listResponse.body.data.list[0]).toMatchObject({
      id: 'booking_001',
      user_id: 'u_demo_001',
      status: 'completed',
      status_label: '已完成',
      service_title_snapshot: '基础洗护 · 标准套餐'
    })

    const detailResponse = await withAdminKey(
      ctx,
      request(app).get('/api/admin/bookings/booking_001')
    )

    expect(detailResponse.status).toBe(200)
    expect(detailResponse.body.data.booking).toMatchObject({
      id: 'booking_001',
      pet_name_snapshot: '橘子',
      store_name_snapshot: 'PetLife 生活馆 · 静安寺店',
      time_slot_label_snapshot: '11:30'
    })
  })

  it('updates order status to completed or cancelled and restores stock on cancellation', async () => {
    const { app, db, ctx, authHeader } = createSeededApp(cleanups)

    const pendingOrderResponse = await request(app).post('/api/user/orders').set(authHeader).send({
      address_id: 'addr_001',
      remark: '管理员改状态测试'
    })

    expect(pendingOrderResponse.status).toBe(201)
    expect(db.prepare('SELECT stock FROM products WHERE id = ?').get('p-001').stock).toBe(47)

    const completeResponse = await withAdminKey(
      ctx,
      request(app)
        .post(`/api/admin/orders/${pendingOrderResponse.body.data.order.id}/status`)
        .send({ status: 'completed' })
    )

    expect(completeResponse.status).toBe(200)
    expect(completeResponse.body.data.order.status).toBe('completed')
    expect(completeResponse.body.data.order.status_label).toBe('已完成')

    const reseededOrderContext = createSeededApp(cleanups)
    const cancelCreateResponse = await request(reseededOrderContext.app)
      .post('/api/user/orders')
      .set(reseededOrderContext.authHeader)
      .send({
      address_id: 'addr_001',
      remark: '管理员取消订单测试'
    })

    expect(cancelCreateResponse.status).toBe(201)
    expect(reseededOrderContext.db.prepare('SELECT stock FROM products WHERE id = ?').get('p-001').stock).toBe(47)

    const cancelResponse = await withAdminKey(
      reseededOrderContext.ctx,
      request(reseededOrderContext.app)
        .post(`/api/admin/orders/${cancelCreateResponse.body.data.order.id}/status`)
        .send({ status: 'cancelled' })
    )

    expect(cancelResponse.status).toBe(200)
    expect(cancelResponse.body.data.order.status).toBe('cancelled')
    expect(reseededOrderContext.db.prepare('SELECT stock FROM products WHERE id = ?').get('p-001').stock).toBe(48)
  })

  it('updates booking status to completed or cancelled', async () => {
    const { app, ctx, authHeader } = createSeededApp(cleanups)

    const createResponse = await request(app).post('/api/user/bookings').set(authHeader).send({
      pet_id: 'pet_001',
      service_id: 's-001',
      store_id: 'store-1',
      time_slot_id: 't-1',
      booking_date: storeDay(3),
      contact_phone: '13527882788',
      note: '管理员预约改状态测试'
    })

    expect(createResponse.status).toBe(201)

    const completeResponse = await withAdminKey(
      ctx,
      request(app)
        .post(`/api/admin/bookings/${createResponse.body.data.booking.id}/status`)
        .send({ status: 'completed' })
    )

    expect(completeResponse.status).toBe(200)
    expect(completeResponse.body.data.booking.status).toBe('completed')
    expect(completeResponse.body.data.booking.status_label).toBe('已完成')

    const secondCreateResponse = await request(app).post('/api/user/bookings').set(authHeader).send({
      pet_id: 'pet_001',
      service_id: 's-001',
      store_id: 'store-2',
      time_slot_id: 't-3',
      booking_date: storeDay(4),
      contact_phone: '13527882788',
      note: '管理员取消预约测试'
    })

    expect(secondCreateResponse.status).toBe(201)

    const cancelResponse = await withAdminKey(
      ctx,
      request(app)
        .post(`/api/admin/bookings/${secondCreateResponse.body.data.booking.id}/status`)
        .send({ status: 'cancelled' })
    )

    expect(cancelResponse.status).toBe(200)
    expect(cancelResponse.body.data.booking.status).toBe('cancelled')
    expect(cancelResponse.body.data.booking.status_label).toBe('已取消')
  })

  it('restricts dashboard data to counts and seven local calendar days', async () => {
    const { app, ctx, db } = createSeededApp(cleanups)
    await request(app).get('/api/admin/dashboard').expect(401)
    db.prepare("UPDATE orders SET status='pendingShipment', created_at=datetime('now')").run()
    db.prepare("UPDATE bookings SET status='pendingService', created_at=datetime('now', '-1 day')").run()
    const res = await withAdminKey(ctx, request(app).get('/api/admin/dashboard')).expect(200)
    const { counts, activity } = res.body.data
    expect(counts).toMatchObject({ orders: 1, bookings: 1, products: db.prepare('SELECT COUNT(*) AS n FROM products').get().n })
    expect(activity).toHaveLength(7)
    expect(activity[5]).toMatchObject({ orders: 0, bookings: 1 })
    expect(activity[6]).toMatchObject({ orders: 1, bookings: 0 })
    expect(res.text).not.toContain('receiver_')
    expect(res.headers['cache-control']).toBe('no-store')
  })
  it('reports by local date, includes shipping and omits cancelled and fully discounted amounts', async () => {
    const { app, ctx, db } = createSeededApp(cleanups)
    const read = (days = 30) => withAdminKey(ctx, request(app).get('/api/admin/dashboard').query({ days }))
    await read(0).expect(400)
    await read('30 days').expect(400)
    db.exec(`
      UPDATE orders SET status='pendingReceipt', subtotal_amount=100, payable_amount=92, shipping_fee=12,
        created_at=datetime('now', '+8 hours', 'start of day', '-8 hours');
      UPDATE bookings SET status='cancelled', payable_amount=90,
        created_at=datetime('now', '+8 hours', 'start of day', '-8 hours', '-1 second');
      UPDATE products SET stock=11, stock_status='inStock', status='active';
      UPDATE products SET stock=10 WHERE id='p-001';
      UPDATE products SET stock=1, status='inactive' WHERE id='p-002';
      UPDATE products SET stock=2, stock_status='soldOut' WHERE id='p-003';
    `)
    const { body: { data } } = await read().expect(200)
    expect(data.lowStockThreshold).toBe(10)
    expect(data.counts).toMatchObject({ inTransit: 1, lowStock: 1, soldOut: 1 })
    expect(data.activity).toHaveLength(30)
    expect(data.activity[28]).toMatchObject({ bookings: 1, cancelledBookings: 1, bookingAmount: 0, orders: 0 })
    expect(data.activity[29]).toMatchObject({ orders: 1, cancelledOrders: 0, orderAmount: 92, bookings: 0 })
    db.exec(`UPDATE orders SET payable_amount=0, total_amount=100;
      UPDATE bookings SET status='completed', subtotal_amount=0, payable_amount=0, service_price_snapshot=68`)
    const next = await read(7).expect(200)
    expect(next.body.data.activity[6].orderAmount).toBe(0)
    expect(next.body.data.activity[5].bookingAmount).toBe(68)
    db.exec("UPDATE orders SET created_at=datetime('now', '-15 days'), subtotal_amount=0")
    expect((await read(7)).body.data.activity.every(d => !d.orders)).toBe(true)
    expect((await read()).body.data.activity[14].orderAmount).toBe(100)
  })

})
