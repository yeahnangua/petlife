import request from 'supertest'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { createTestContext } from './helpers/createTestContext.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { storeDay } from './helpers/dates.js'

let app, ctx, auth, db, date
beforeEach(() => {
  ctx = createTestContext()
  app = createApp({ ...ctx, demoLoginEnabled: true })
  db = app.locals.db
  auth = createDemoUserAuthHeader(db)
  date = storeDay(3)
})
afterEach(() => {
  db.close()
  ctx.cleanup()
})
const endpoint = '/api/admin/schedule'
const admin = builder => builder.set('x-admin-key', ctx.adminKey)
const read = (day = date) => admin(request(app).get(endpoint)).query({ date: day, store_id: 'store-1' })
const set = (capacity, previous, day = date) => admin(request(app).put(endpoint)).send({
  date: day, store_id: 'store-1', slot_id: 't-1', previous, capacity
})
async function publicSlot(store = 'store-1', day = date) {
  const response = await request(app).get('/api/public/stores/' + store + '/slots').query({ date: day, serviceId: 's-001' })
  return response.body.data.list[0]
}
async function book(day = date) {
  return request(app).post('/api/user/bookings').set(auth).send({
    pet_id: 'pet_001', service_id: 's-001', store_id: 'store-1', time_slot_id: 't-1',
    booking_date: day, contact_phone: '13527882788'
  })
}

it('scopes a pause to one store, date and slot, preserving bookings and rejecting stale writes', async () => {
  const previous = (await read()).body.data.slots[0]
  expect(previous).toMatchObject({ capacity: 3, base: 3, used: 0 })
  const created = (await book()).body.data.booking
  expect((await set(0, previous)).status).toBe(409)
  const refreshed = (await read()).body.data
  expect(refreshed.appointments).toHaveLength(1)
  expect(refreshed.appointments[0]).toMatchObject({ id: created.id, start: '10:00', duration: 60 })
  expect(refreshed.appointments[0]).not.toHaveProperty('contact_phone')
  const paused = (await set(0, refreshed.slots[0])).body.data.slots[0]
  expect(paused).toMatchObject({ paused: true, capacity: 0, used: 1 })
  expect((await set(5, refreshed.slots[0])).status).toBe(409)
  expect(await publicSlot()).toMatchObject({ paused: true, remaining: 0, isAvailable: false })
  expect(await publicSlot('store-2')).toMatchObject({ capacity: 3, isAvailable: true })
  expect(await publicSlot('store-1', storeDay(4))).toMatchObject({ capacity: 3, isAvailable: true })
  expect((await book()).status).toBe(409)
  const other = (await book(storeDay(4))).body.data.booking
  const change = () => request(app).post('/api/user/bookings/' + other.id + '/reschedule').set(auth).send({
    booking_date: date, time_slot_id: 't-1', previous_date: storeDay(4), previous_slot_id: 't-1'
  })
  expect((await change()).status).toBe(409)
  const restored = await set(null, paused)
  expect(restored.body.data.slots[0]).toMatchObject({ capacity: 3, remaining: 2, isAvailable: true })
  expect(restored.body.data.appointments[0].status).toBe('pendingService')
  expect((await change()).status).toBe(200)
  const updated = (await read()).body.data.slots[0]
  expect((await set(1, updated)).status).toBe(409)
  expect((await set(2, updated)).status).toBe(200)
  expect((await book()).status).toBe(409)
  expect(await publicSlot()).toMatchObject({ remaining: 0, capacity: 2, used: 2 })
})

it('requires admin auth, valid dates and nonnegative whole limits on future active slots', async () => {
  expect((await request(app).get(endpoint)).status).toBe(401)
  expect((await request(app).put(endpoint)).status).toBe(401)
  expect((await read('2027-02-29')).status).toBe(400)
  const previous = (await read()).body.data.slots[0]
  for (const value of [-1, 1.5, '7', false, 10000, undefined]) {
    expect((await set(value, previous)).status).toBe(400)
  }
  expect((await set(0, previous, storeDay(-1))).status).toBe(409)
  db.prepare("UPDATE time_slots SET is_enabled=0 WHERE id='t-1'").run()
  expect((await set(0, previous)).status).toBe(409)
  expect(db.prepare('SELECT COUNT(*) AS n FROM store_slot_limits').get().n).toBe(0)
})

it('prevents both staff and customers acting on the old date after a reschedule', async () => {
  const created = (await book()).body.data.booking
  const path = '/api/user/bookings/' + created.id
  const move = await request(app).post(path + '/reschedule').set(auth).send({
    booking_date: storeDay(5), time_slot_id: 't-2', previous_date: date, previous_slot_id: 't-1'
  })
  expect(move.status).toBe(200)
  const confirmation = { date, slot: 't-1', start: '10:00' }
  const staff = status => admin(request(app).post('/api/admin/bookings/' + created.id + '/status')).send({ status, confirmation })
  expect((await staff('completed')).status).toBe(409)
  expect((await staff('cancelled')).status).toBe(409)
  const cancel = current => request(app).post(path + '/cancel').set(auth).send({ confirmation: current })
  expect((await cancel(confirmation)).status).toBe(409)
  expect((await read(storeDay(5))).body.data.appointments[0].status).toBe('pendingService')
  expect((await cancel({ date: storeDay(5), slot: 't-2', start: '11:30' })).status).toBe(200)
})

it('summarizes seven days by actual start and keeps the daily capacity consistent across stores', async () => {
  await book()
  db.exec("UPDATE time_slots SET sort_order=9 WHERE id='t-1'")
  const load = async (id = 'store-1') => {
    const res = await request(app).get('/api/public/stores/' + id + '/slots')
      .query({ date, serviceId: 's-001', week: 1 }).expect(200)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.body.data.week.map(row => row.date)).toEqual(Array.from({ length: 7 }, (_, i) => storeDay(i)))
    return res.body.data
  }
  const first = await load()
  expect(first.week[3]).toMatchObject({ remaining: 5, earliest: { id: 't-1', start: '10:00' } })
  expect(first.week[4].remaining).toBe(6)
  await set(0, (await read()).body.data.slots[0])
  const next = await load()
  expect(next.week[3]).toMatchObject({ remaining: 3, earliest: { id: 't-2', start: '11:30' } })
  expect(next.list.find(slot => slot.id === 't-1').paused).toBe(true)
  expect((await load('store-2')).week[3].remaining).toBe(6)
  db.exec('UPDATE time_slots SET is_enabled=0')
  expect((await load()).week[3]).toMatchObject({ remaining: 0, earliest: null })
})

it('shows store contact details and requires the store to handle an appointment after its start', async () => {
  const id = (await book()).body.data.booking.id
  const path = '/api/user/bookings/' + id
  const detail = async () => (await request(app).get(path).set(auth).expect(200)).body.data.booking
  expect(await detail()).toMatchObject({ can_cancel: true, store_contact: { address: expect.any(String) } })
  db.prepare('UPDATE bookings SET booking_date=? WHERE id=?').run(storeDay(-1), id)
  expect(await detail()).toMatchObject({ can_cancel: false, can_reschedule: false })
  await request(app).post(path + '/cancel').set(auth).expect(409)
  await admin(request(app).post('/api/admin/bookings/' + id + '/status')).send({ status: 'cancelled' }).expect(200)
})

function cell(day, index = 0) {
  const { id, capacity, base, used, start_time, end_time } = day.slots[index]
  return { date: day.date, slot_id: id, previous: { capacity, base, used, start_time, end_time } }
}
const weekly = (items, capacity) => admin(request(app).put(endpoint + '/week'))
  .send({ store_id: 'store-1', date, items, capacity })

it('publishes only the selected branch cells, respects existing bookings, and restores per-slot defaults', async () => {
  await book()
  const { week } = (await read()).body.data
  expect(week.map(item => item.date)).toEqual(Array.from({ length: 7 }, (_, i) => storeDay(i)))
  expect(week[3].available).toBe(5)
  expect(JSON.stringify(week)).not.toMatch(/pet_name|phone|booking_no|user_id|appointments/)
  const saved = await weekly([cell(week[3]), cell(week[3], 1), cell(week[5], 2)], 0).expect(200)
  const paused = saved.body.data.week
  expect(saved.body.data.appointments[0].status).toBe('pendingService')
  expect(paused[3].available).toBe(2)
  expect(paused[4].available).toBe(6)
  expect(paused[5].available).toBe(4)
  expect(await publicSlot()).toMatchObject({ used: 1, remaining: 0, isAvailable: false })
  expect(await publicSlot('store-2')).toMatchObject({ remaining: 3, isAvailable: true })
  const openings = (await request(app).get('/api/public/openings')).body.data
  expect(openings.stores[0].days[3].map(item => item.id)).toEqual(['t-3'])
  const restored = await weekly([cell(paused[3]), cell(paused[5], 2)], null).expect(200)
  expect(restored.body.data.week[3].available).toBe(4)
  expect(restored.body.data.week[5].available).toBe(6)
  const setFive = await weekly([cell(restored.body.data.week[3], 1)], 5).expect(200)
  expect(setFive.body.data.week[3].available).toBe(9)
})

it('rejects the entire change after a new booking, retiming or template change', async () => {
  const { week } = (await read()).body.data
  const changes = [cell(week[2]), cell(week[3])]
  await book()
  await weekly(changes, 0).expect(409)
  const next = (await read()).body.data.week
  db.exec("UPDATE time_slots SET start_time='11:40' WHERE id='t-2'")
  await weekly([cell(next[3]), cell(next[5], 1)], 3).expect(409)
  db.exec("UPDATE stores SET status='inactive' WHERE id='store-1'")
  await weekly([cell(next[2])], 1).expect(409)
  expect((await read()).body.data.week[2].available).toBe(0)
  expect(db.prepare('SELECT COUNT(*) AS n FROM store_slot_limits').get().n).toBe(0)
})

it('rejects unauthenticated, duplicate, malformed and out-of-week bulk submissions', async () => {
  await request(app).put(endpoint + '/week').send({}).expect(401)
  const selected = cell((await read()).body.data.week[3])
  for (const items of [[], [null], [selected, selected], Array(101).fill(selected)]) {
    await weekly(items, 1).expect(400)
  }
  for (const capacity of [1.2, -2, 10000, '5', undefined]) await weekly([selected], capacity).expect(400)
  await weekly([{ ...selected, date: storeDay(7) }], 0).expect(409)
  await weekly([{ ...selected, previous: {} }], 4).expect(409)
  expect(db.prepare('SELECT COUNT(*) AS n FROM store_slot_limits').get().n).toBe(0)
})

it('detects restored limits and rejects ambiguous or inapplicable demand requests', async () => {
  const slot = (await read()).body.data.slots[0]
  const submit = (max_extra, previous = slot, options = {}) => admin(request(app).put(endpoint + '/week'))
    .send({ date, store_id: 'store-1', items: [{ date, slot_id: slot.id, previous }], max_extra, ...options })
  for (const value of [0, -1, 1.5, '1', 10000, null, true]) await submit(value).expect(400)
  await submit(1, slot, { capacity: 0 }).expect(400)
  await submit(1, { ...slot, revision: undefined }).expect(400)
  await submit(1).expect(409)
  const paused = (await set(0, slot)).body.data.slots[0]
  await submit(1, paused).expect(409)
  const restored = (await set(null, paused)).body.data.slots[0]
  expect(restored.revision).toBeGreaterThan(slot.revision)
  await set(5, slot).expect(409)
  expect(await publicSlot()).toMatchObject({ capacity: 3, remaining: 3 })
})
