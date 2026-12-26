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
