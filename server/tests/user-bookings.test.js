import { storeDay } from './helpers/dates.js'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { createDatabase } from '../src/db/index.js'
import { migrate } from '../src/db/migrate.js'
import { seed } from '../src/db/seed.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { createTestContext } from './helpers/createTestContext.js'
import { getStoreDateTime } from '../src/utils/storeTime.js'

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

describe('user booking apis', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()()
    }
  })

  it('rechecks the service, pet, store, amount and actual start before reserving a slot', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)
    const count = () => db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n
    const before = count()
    const { name, address } = db.prepare("SELECT name, address FROM stores WHERE id = 'store-1'").get()
    const confirmation = {
      store: name, address, pet: '橘子', price: 108, payable: 108, service: '基础洗护 · 标准套餐',
      slot: '10:00', start: '10:00', duration: 60
    }
    const submit = data => request(app).post('/api/user/bookings').set(authHeader).send({
      pet_id: 'pet_001', service_id: 's-001', store_id: 'store-1', time_slot_id: 't-1',
      booking_date: storeDay(1), contact_phone: '13527882788', request_id: 'confirm', confirmation: data
    })
    for (const key of Object.keys(confirmation)) {
      const response = await submit({ ...confirmation, [key]: 'outdated' })
      expect(response.status).toBe(409)
      expect(response.body.code).toBe(40910)
    }
    db.prepare("UPDATE time_slots SET start_time = '10:15' WHERE id = 't-1'").run()
    expect((await submit(confirmation)).status).toBe(409)
    expect(count()).toBe(before)
    const result = await submit({ ...confirmation, start: '10:15' })
    expect(result.status).toBe(201)
    expect(result.body.data.booking.scheduled_at).toBe(storeDay(1) + ' 10:15')
    expect((await submit(confirmation)).body.data.booking.id).toBe(result.body.data.booking.id)
    expect(count()).toBe(before + 1)
  })

  it('creates a booking for a valid pet, service, store, slot, and date', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)

    const createResponse = await request(app).post('/api/user/bookings').set(authHeader).send({
      pet_id: 'pet_001',
      service_id: 's-001',
      store_id: 'store-1',
      time_slot_id: 't-1',
      booking_date: storeDay(1),
      contact_phone: '13527882788',
      note: '猫咪比较敏感，请轻一点。'
    })

    expect(createResponse.status).toBe(201)
    expect(createResponse.body.data.booking.status).toBe('pendingService')
    expect(createResponse.body.data.booking.status_label).toBe('待服务')
    expect(createResponse.body.data.booking.booking_no).toMatch(/^BK\d+/)
    expect(createResponse.body.data.booking.service_price_snapshot).toBe(108)
    expect(createResponse.body.data.booking.store_name_snapshot).toBe('PetLife 生活馆 · 静安寺店')
    expect(createResponse.body.data.booking.time_slot_label_snapshot).toBe('10:00')

    const createdRow = db
      .prepare(
        `
          SELECT service_title_snapshot, store_name_snapshot, time_slot_label_snapshot, status
          FROM bookings
          WHERE id = ?
        `
      )
      .get(createResponse.body.data.booking.id)

    expect(createdRow).toEqual({
      service_title_snapshot: '基础洗护 · 标准套餐',
      store_name_snapshot: 'PetLife 生活馆 · 静安寺店',
      time_slot_label_snapshot: '10:00',
      status: 'pendingService'
    })
  })

  it('applies a valid service coupon when creating a booking and marks it used', async () => {
    const { app, db, ctx, authHeader } = createSeededApp(cleanups)

    const createCampaignResponse = await withAdminKey(
      ctx,
      request(app).post('/api/admin/coupon-campaigns').send({
        name: '洗护服务券',
        description: '预约服务满 99 减 20',
        discount_amount: 20,
        min_order_amount: 99,
        total_limit: 100,
        target_type: 'service',
        valid_from: '2020-06-01 00:00:00',
        valid_to: '2099-12-31 23:59:59'
      })
    )
    const campaignId = createCampaignResponse.body.data.item.id
    const issueResponse = await withAdminKey(
      ctx,
      request(app).post(`/api/admin/coupon-campaigns/${campaignId}/issue`).send({
        user_id: 'u_demo_001'
      })
    )
    const couponId = issueResponse.body.data.item.id

    const createResponse = await request(app).post('/api/user/bookings').set(authHeader).send({
      pet_id: 'pet_001',
      service_id: 's-001',
      store_id: 'store-1',
      time_slot_id: 't-1',
      booking_date: storeDay(1),
      contact_phone: '13527882788',
      coupon_id: couponId,
      note: '使用预约服务券'
    })

    expect(createResponse.status).toBe(201)
    expect(createResponse.body.data.booking).toMatchObject({
      service_price_snapshot: 108,
      subtotal_amount: 108,
      discount_amount: 20,
      payable_amount: 88,
      coupon_id: couponId,
      coupon_name_snapshot: '洗护服务券'
    })

    const coupon = db
      .prepare('SELECT status, used_order_id FROM user_coupons WHERE id = ?')
      .get(couponId)

    expect(coupon).toEqual({
      status: 'used',
      used_order_id: createResponse.body.data.booking.id
    })
  })

  it('rejects a product-only coupon when creating a booking', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const createResponse = await request(app).post('/api/user/bookings').set(authHeader).send({
      pet_id: 'pet_001',
      service_id: 's-001',
      store_id: 'store-1',
      time_slot_id: 't-1',
      booking_date: storeDay(1),
      contact_phone: '13527882788',
      coupon_id: 'uc_demo_001',
      note: '错误券类型测试'
    })

    expect(createResponse.status).toBe(409)
    expect(createResponse.body.message).toBe('coupon target is not supported')
  })

  it('returns 409 when the target slot is already full', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)

    db.prepare('UPDATE bookings SET booking_date = ?').run(storeDay())
    const createResponse = await request(app).post('/api/user/bookings').set(authHeader).send({
      pet_id: 'pet_002',
      service_id: 's-001',
      store_id: 'store-1',
      time_slot_id: 't-2',
      booking_date: storeDay(),
      contact_phone: '13527882788',
      note: '预约满额测试'
    })

    expect(createResponse.status).toBe(409)
    expect(createResponse.body.message).toBe('time slot is full')
    expect(db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count).toBe(1)
  })

  it('rejects a booking after the selected slot has started today', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)
    const today = getStoreDateTime().date

    db.prepare("UPDATE time_slots SET start_time = '00:00' WHERE id = 't-1'").run()

    const createResponse = await request(app).post('/api/user/bookings').set(authHeader).send({
      pet_id: 'pet_001',
      service_id: 's-001',
      store_id: 'store-1',
      time_slot_id: 't-1',
      booking_date: today,
      contact_phone: '13527882788',
      note: '已开始时段测试'
    })

    expect(createResponse.status).toBe(409)
    expect(createResponse.body.message).toBe('time slot has started')
    expect(db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count).toBe(1)
  })

  it('lists bookings and returns booking detail snapshots', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const listResponse = await request(app).get('/api/user/bookings').set(authHeader)

    expect(listResponse.status).toBe(200)
    expect(listResponse.body.data.list).toHaveLength(1)
    expect(listResponse.body.data.list[0]).toMatchObject({
      id: 'booking_001',
      booking_no: 'BK20260410002',
      pet_name_snapshot: '橘子',
      service_title_snapshot: '基础洗护 · 标准套餐',
      store_name_snapshot: 'PetLife 生活馆 · 静安寺店',
      time_slot_label_snapshot: '11:30',
      booking_date: '2026-04-10',
      status: 'completed',
      status_label: '已完成'
    })

    const detailResponse = await request(app).get('/api/user/bookings/booking_001').set(authHeader)

    expect(detailResponse.status).toBe(200)
    expect(detailResponse.body.data.booking).toMatchObject({
      id: 'booking_001',
      pet_id: 'pet_001',
      service_id: 's-001',
      store_id: 'store-1',
      time_slot_id: 't-2',
      contact_phone: '13527882788',
      note: '猫咪胆小，请轻声安抚。'
    })
  })

  it('cancels a pending booking and marks it as cancelled', async () => {
    const { app, authHeader } = createSeededApp(cleanups)

    const createResponse = await request(app).post('/api/user/bookings').set(authHeader).send({
      pet_id: 'pet_001',
      service_id: 's-001',
      store_id: 'store-2',
      time_slot_id: 't-3',
      booking_date: storeDay(2),
      contact_phone: '13527882788',
      note: '取消预约测试'
    })

    expect(createResponse.status).toBe(201)

    const cancelResponse = await request(app)
      .post(`/api/user/bookings/${createResponse.body.data.booking.id}/cancel`)
      .set(authHeader)

    expect(cancelResponse.status).toBe(200)
    expect(cancelResponse.body.data.booking.status).toBe('cancelled')
    expect(cancelResponse.body.data.booking.status_label).toBe('已取消')

    const detailResponse = await request(app)
      .get(`/api/user/bookings/${createResponse.body.data.booking.id}`)
      .set(authHeader)

    expect(detailResponse.status).toBe(200)
    expect(detailResponse.body.data.booking.status).toBe('cancelled')
  })
})

describe('live availability and rescheduling', () => {
  const cleanups = []
  afterEach(() => { while (cleanups.length) cleanups.pop()() })
  const payload = () => ({
    pet_id: 'pet_001', service_id: 's-001', store_id: 'store-1',
    time_slot_id: 't-1', booking_date: storeDay(), contact_phone: '13800000000',
    request_id: 'confirmation-A'
  })
  const endpoint = '/api/user/bookings'

  it('rejects impossible dates and marks all past slots as started', async () => {
    const { app, authHeader } = createSeededApp(cleanups)
    for (const [date, status] of [['2027-02-29', 400], ['2026-13-01', 400], [storeDay(-1), 409]]) {
      const res = await request(app).post(endpoint).set(authHeader).send({ ...payload(), booking_date: date })
      expect(res.status).toBe(status)
      const slots = await request(app).get('/api/public/stores/store-1/slots').query({ date, serviceId: 's-001' })
      if (status === 400) expect(slots.status).toBe(400)
      else expect(slots.body.data.list.every(slot => slot.started && !slot.isAvailable)).toBe(true)
    }
  })

  it('deduplicates retries and moves the same reservation once, protecting price and original capacity', async () => {
    const { app, authHeader, db } = createSeededApp(cleanups)
    const create = () => request(app).post(endpoint).set(authHeader).send(payload())
    const first = (await create()).body.data.booking
    expect(first).toMatchObject({ can_reschedule: true, start_time: '10:00', duration_minutes: 60 })
    expect((await create()).body.data.booking.id).toBe(first.id)
    const target = { booking_date: storeDay(2), time_slot_id: 't-2',
      previous_date: first.booking_date, previous_slot_id: first.time_slot_id }
    const move = (changes = {}) => request(app).post(endpoint + '/' + first.id + '/reschedule')
      .set(authHeader).send({ ...target, ...changes })
    db.prepare("UPDATE bookings SET booking_date = ? WHERE id = 'booking_001'").run(target.booking_date)
    expect((await move()).status).toBe(409)
    expect((await move({ booking_date: storeDay(-1) })).status).toBe(409)
    expect((await create()).body.data.booking).toMatchObject({ booking_date: first.booking_date, time_slot_id: 't-1' })
    db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = 'booking_001'").run()
    db.prepare("UPDATE services SET member_price = 999 WHERE id = 's-001'").run()
    const moved = (await move()).body.data.booking
    expect(moved).toMatchObject({ id: first.id, booking_date: target.booking_date, time_slot_id: 't-2',
      payable_amount: first.payable_amount, start_time: '11:30' })
    expect((await move()).status).toBe(200)
    expect((await move({ time_slot_id: 't-3' })).body.message).toBe('booking has changed')
    expect(db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE status = 'pendingService'").get().n).toBe(1)
    expect(db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE booking_date = ?').get(first.booking_date).n).toBe(0)
    await request(app).post(endpoint + '/' + first.id + '/cancel').set(authHeader).expect(200)
    expect((await move()).status).toBe(409)
  })
})
