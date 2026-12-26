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
})
