import { afterEach, beforeEach, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { createTestContext } from './helpers/createTestContext.js'
import { openingCalendar, slotAvailability } from '../src/services/storeSchedule.js'
import { listEnabledTimeSlots } from '../src/repositories/timeSlotRepository.js'

let ctx, app, db
beforeEach(() => {
  ctx = createTestContext()
  app = createApp({ ...ctx, demoLoginEnabled: true })
  db = app.locals.db
})
afterEach(() => {
  db.close()
  ctx.cleanup()
})

it('exposes open start times only with live capacity and seven local dates, including the new year', () => {
  const instant = new Date('2026-12-31T02:00:00Z')
  const day = '2026-12-31'
  db.exec("UPDATE bookings SET booking_date='2026-12-31',store_id='store-1',time_slot_id='t-2',status='pendingService'")
  db.exec("INSERT INTO store_slot_limits VALUES ('store-2','2026-12-31','t-3',0)")
  db.exec("INSERT INTO store_slot_limits VALUES ('store-1','2027-01-01','t-3',7)")
  const result = openingCalendar(db, instant)
  expect(result.dates).toHaveLength(7)
  expect(result.dates[6]).toBe('2027-01-06')
  expect(result.stores[0].days[0]).toEqual([{ id: 't-3', start: '14:30', label: '14:30', remaining: 2 }])
  expect(result.stores[1].days[0]).toEqual([{ id: 't-2', start: '11:30', label: '11:30', remaining: 1 }])
  expect(result.stores[0].days[1].at(-1).remaining).toBe(7)
  const slots = listEnabledTimeSlots(db)
  for (const store of result.stores) {
    for (const [i, date] of result.dates.entries()) {
      const list = slotAvailability(db, store.id, date, slots, instant).filter(row => row.isAvailable)
      expect(store.days[i].map(row => [row.id, row.remaining])).toEqual(list.map(row => [row.id, row.remaining]))
    }
  }
  db.prepare("UPDATE bookings SET status='cancelled' WHERE booking_date=?").run(day)
  expect(openingCalendar(db, instant).stores[0].days[0][0].id).toBe('t-2')
})

it('never caches open slots, lists active stores only and excludes operator and guest data', async () => {
  db.exec("UPDATE stores SET status='inactive' WHERE id='store-1'; UPDATE time_slots SET is_enabled=0 WHERE id='t-3'")
  const result = await request(app).get('/api/public/openings').expect(200).expect('Cache-Control', 'no-store')
  const data = result.body.data
  expect(data.stores.map(item => item.id)).toEqual(['store-2'])
  expect(data.stores[0].days.flat().some(row => row.id === 't-3')).toBe(false)
  expect(JSON.stringify(data)).not.toMatch(/used|phone|booking_no|capacity|pet_name|user_id|revision/)
  db.exec("UPDATE stores SET status='inactive'")
  expect(openingCalendar(db).stores).toEqual([])
})
