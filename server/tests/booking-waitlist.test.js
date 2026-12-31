import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { createDatabase } from '../src/db/index.js'
import { migrate } from '../src/db/migrate.js'
import { seed } from '../src/db/seed.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { createTestContext } from './helpers/createTestContext.js'
import { storeDay } from './helpers/dates.js'
import {
  claimWaitlistOffer,
  joinBookingWaitlist,
  leaveBookingWaitlist,
  listBookingWaitlist
} from '../src/services/bookingWaitlist.js'
import { cancelUserBooking, createUserBooking, rescheduleUserBooking } from '../src/services/bookingService.js'
import { updateAdminBookingStatus } from '../src/services/adminOperationsService.js'
import { slotAvailability, schedule, changeLimit, changeWeekLimits } from '../src/services/storeSchedule.js'
import { getStoreSlots } from '../src/services/catalogService.js'
import { inboxSummary, listInbox } from '../src/services/inbox.js'
import {
  deleteAdminService, deleteAdminStore, deleteAdminTimeSlot, getAdminTimeSlots, updateAdminTimeSlot
} from '../src/services/adminCatalogService.js'

const STORE = 'store-1'
const DATE = storeDay(1)
const SLOT = 't-2'
const WINDOW_SECONDS = 30 * 60
let sequence = 0

function createSeededDb(cleanups) {
  const ctx = createTestContext()
  cleanups.push(() => ctx.cleanup())
  const db = createDatabase(ctx.dbPath)
  cleanups.push(() => db.close())
  migrate(db)
  seed(db)
  return { db, ctx }
}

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

function addUser(db, id) {
  const stamp = '2026-01-01 00:00:00'
  db.prepare(`INSERT INTO users(id, nickname, phone, avatar_url, member_level, points, created_at, updated_at)
    VALUES (?, ?, '13800000000', '/images/avatars/cat.svg', 'PetLife 普通会员', 0, ?, ?)`)
    .run(id, '用户' + id, stamp, stamp)
  db.prepare(`INSERT INTO pets(id, user_id, name, type, breed, gender, birthday, weight, neutered,
      allergies_json, preferences_json, avatar_url, color, created_at, updated_at)
    VALUES (?, ?, '毛球', 'cat', '中华田园猫', 'male', '2022-01-01', 4.5, 0, '[]', '[]',
      '/images/avatars/cat.svg', '#D97757', ?, ?)`).run('pet_' + id, id, stamp, stamp)
  return 'pet_' + id
}

function fillSlot(db, userId, petId, { date = DATE, slotId = SLOT, storeId = STORE, status = 'pendingService' } = {}) {
  const id = 'wl_fill_' + (++sequence)
  const slot = db.prepare('SELECT * FROM time_slots WHERE id = ?').get(slotId)
  const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(storeId)
  const stamp = '2026-01-01 00:00:00'
  db.prepare(`INSERT INTO bookings (id, booking_no, user_id, pet_id, pet_name_snapshot, pet_type_snapshot,
      service_id, service_title_snapshot, service_cover_snapshot, service_price_snapshot,
      store_id, store_name_snapshot, time_slot_id, time_slot_label_snapshot, start_snapshot, duration_snapshot,
      booking_date, status, status_label, contact_phone, note, created_at, updated_at)
    VALUES (?, ?, ?, ?, '毛球', 'cat', 's-001', '基础洗护 · 标准套餐', '/images/services/bath.svg', 108,
      ?, ?, ?, ?, ?, 60, ?, ?, '待服务', '13800000001', '', ?, ?)`)
    .run(id, 'BK' + id, userId, petId, storeId, store.name, slotId, slot.label, slot.start_time,
      date, status, stamp, stamp)
  return id
}

function join(db, userId, overrides = {}, now) {
  return joinBookingWaitlist(db, userId, {
    store_id: STORE, booking_date: DATE, time_slot_id: SLOT, service_id: 's-001', ...overrides
  }, now)
}

function slotAt(db, now) {
  const [slot] = slotAvailability(db, STORE, DATE, db.prepare("SELECT * FROM time_slots WHERE id='t-2'").all(), now)
  return slot
}

function detail(db, userId, id) {
  return db.prepare('SELECT status, booking_id FROM booking_waitlist WHERE user_id=? AND id=?').get(userId, id)
}

function inboxFor(db, userId, event) {
  return db.prepare('SELECT * FROM inbox WHERE user_id=? AND event=? ORDER BY id').all(userId, event)
}

function previousOf(slot) {
  const { capacity, base, used, start_time, end_time } = slot
  return { capacity, base, used, start_time, end_time }
}

function pauseWithHold(db) {
  const previous = schedule(db, { date: DATE, store_id: STORE }).slots.find(item => item.id === SLOT)
  changeLimit(db, { store_id: STORE, date: DATE, slot_id: SLOT, capacity: 0, previous })
  expect(slotAt(db)).toMatchObject({ paused: true, held: 1, remaining: 0, isAvailable: false })
}

describe('booking waitlist', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) cleanups.pop()()
  })

  it('queues only full slots, keeps arrival order and records a fulfilled waiting entry', () => {
    const { db } = createSeededDb(cleanups)
    const petA = addUser(db, 'u_a')
    addUser(db, 'u_b')
    const petC = addUser(db, 'u_c')
    fillSlot(db, 'u_c', petC)

    const first = join(db, 'u_a')
    expect(first).toMatchObject({
      status: 'waiting', position: 1, store_id: STORE, slot_label: '11:30', service_title: '基础洗护 · 标准套餐'
    })
    const second = join(db, 'u_b')
    expect(second.position).toBe(2)
    expect(join(db, 'u_a').id).toBe(first.id)
    expect(db.prepare('SELECT COUNT(*) AS n FROM booking_waitlist').get().n).toBe(2)
    expect(slotAt(db)).toMatchObject({ capacity: 1, used: 1, held: 0, waiting: 2, remaining: 0, isAvailable: false })

    expect(() => join(db, 'u_a', { time_slot_id: 't-1' })).toThrow('该时段仍有空位，请直接预约')
    expect(() => join(db, 'u_c')).toThrow('你已预约该时段')
    db.prepare("INSERT INTO store_slot_limits(store_id, booking_date, time_slot_id, capacity) VALUES (?, ?, 't-3', 0)")
      .run(STORE, DATE)
    expect(() => join(db, 'u_a', { time_slot_id: 't-3' })).toThrow('该时段已暂停预约，暂不接受候补')
    expect(() => join(db, 'u_a', { booking_date: storeDay(-1) })).toThrow('该时段已开始，无法候补')

    db.prepare("UPDATE bookings SET status='cancelled' WHERE user_id='u_c'").run()
    const booking = createUserBooking(db, 'u_a', {
      pet_id: petA, service_id: 's-001', store_id: STORE, time_slot_id: SLOT,
      booking_date: DATE, contact_phone: '13800000001'
    })
    expect(booking.id).toMatch(/^booking_/)
    expect(detail(db, 'u_a', first.id)).toEqual({ status: 'booked', booking_id: booking.id })
    expect(detail(db, 'u_b', second.id).status).toBe('waiting')
  })

  it.each([false, true])('holds a FIFO seat for 30 minutes and converts it once (paused=%s)', paused => {
    const { db } = createSeededDb(cleanups)
    const petA = addUser(db, 'u_a')
    addUser(db, 'u_b')
    const petC = addUser(db, 'u_c')
    const fill = fillSlot(db, 'u_c', petC)
    const first = join(db, 'u_a')
    const second = join(db, 'u_b')

    cancelUserBooking(db, 'u_c', fill)
    expect(detail(db, 'u_a', first.id).status).toBe('offered')
    expect(detail(db, 'u_b', second.id).status).toBe('waiting')
    expect(slotAt(db)).toMatchObject({ used: 0, held: 1, waiting: 1, remaining: 0, isAvailable: false })

    const notices = inboxFor(db, 'u_a', 'waitlist.offered')
    expect(notices).toHaveLength(1)
    expect(notices[0].source).toBe(String(first.id))
    expect(notices[0].summary).toContain('11:30')
    const entry = listBookingWaitlist(db, 'u_a').list.find(item => item.id === first.id)
    expect(entry.status).toBe('offered')
    expect(entry.expires_in_seconds).toBeGreaterThan(WINDOW_SECONDS - 5)
    expect(entry.expires_in_seconds).toBeLessThanOrEqual(WINDOW_SECONDS)
    if (paused) {
      pauseWithHold(db)
      expect(listBookingWaitlist(db, 'u_a').list[0]).toMatchObject({ paused: true, status: 'offered' })
      expect(listBookingWaitlist(db, 'u_b').list[0]).toMatchObject({ paused: true, status: 'waiting', position: 1 })
    }

    expect(() => createUserBooking(db, 'u_c', {
      pet_id: petC, service_id: 's-001', store_id: STORE, time_slot_id: SLOT,
      booking_date: DATE, contact_phone: '13800000001'
    })).toThrow('time slot is full')

    expect(() => createUserBooking(db, 'u_c', {
      pet_id: petC, service_id: 's-001', store_id: STORE, time_slot_id: SLOT,
      booking_date: DATE, contact_phone: '13800000001', waitlist_id: first.id
    })).toThrow('候补记录不存在')
    expect(() => createUserBooking(db, 'u_a', {
      pet_id: petA, service_id: 's-001', store_id: STORE, time_slot_id: 't-1',
      booking_date: DATE, contact_phone: '13800000001', waitlist_id: first.id
    })).toThrow('候补时段与预约时段不一致')

    const booked = createUserBooking(db, 'u_a', {
      pet_id: petA, service_id: 's-001', store_id: STORE, time_slot_id: SLOT,
      booking_date: DATE, contact_phone: '13800000001', waitlist_id: first.id
    })
    expect(detail(db, 'u_a', first.id)).toEqual({ status: 'booked', booking_id: booked.id })
    expect(slotAt(db)).toMatchObject({ used: 1, held: 0, waiting: 1, remaining: 0, isAvailable: false })
    expect(detail(db, 'u_b', second.id).status).toBe('waiting')
    if (paused) {
      expect(() => createUserBooking(db, 'u_a', {
        pet_id: petA, service_id: 's-001', store_id: STORE, time_slot_id: SLOT,
        booking_date: DATE, contact_phone: booked.contact_phone, waitlist_id: first.id
      })).toThrow('time slot is full')
      cancelUserBooking(db, 'u_a', booked.id)
      expect(slotAt(db)).toMatchObject({ paused: true, used: 0, held: 0, waiting: 1, remaining: 0 })
    }
  })

  it('expires an unclaimed offer, releases its hold and offers the seat to the next waiter', () => {
    const { db } = createSeededDb(cleanups)
    addUser(db, 'u_a')
    addUser(db, 'u_b')
    const petC = addUser(db, 'u_c')
    const fill = fillSlot(db, 'u_c', petC)
    const first = join(db, 'u_a')
    const second = join(db, 'u_b')
    cancelUserBooking(db, 'u_c', fill)

    const offered = listBookingWaitlist(db, 'u_a').list.find(item => item.id === first.id)
    expect(offered.status).toBe('offered')
    const deadline = Date.parse(offered.expires_at.replace(' ', 'T') + 'Z')
    const later = new Date(deadline + 61 * 1000)

    expect(slotAt(db, later)).toMatchObject({ used: 0, held: 0, waiting: 1, remaining: 1, isAvailable: true })
    const next = listBookingWaitlist(db, 'u_b', later).list.find(item => item.id === second.id)
    expect(next).toMatchObject({ status: 'offered', expires_in_seconds: WINDOW_SECONDS })
    expect(inboxFor(db, 'u_b', 'waitlist.offered')).toHaveLength(1)
    expect(detail(db, 'u_a', first.id).status).toBe('expired')

    expect(claimWaitlistOffer(db, 'u_a', first.id, { storeId: STORE, bookingDate: DATE, timeSlotId: SLOT }, later)).toBeNull()
    expect(slotAt(db, later)).toMatchObject({ held: 1, remaining: 0, isAvailable: false })
  })

  it('limits short-notice offers to the start time and closes the whole queue at opening', () => {
    const { db } = createSeededDb(cleanups)
    const before = new Date(DATE + 'T11:25:00+08:00')
    const start = new Date(DATE + 'T11:30:00+08:00')
    db.prepare("UPDATE time_slots SET start_time='11:30' WHERE id=?").run(SLOT)
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    addUser(db, 'u_a')
    addUser(db, 'u_b')
    join(db, 'u_a', {}, before)
    join(db, 'u_b', {}, before)
    db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(fill)
    const [offer] = listBookingWaitlist(db, 'u_a', before).list
    expect(offer.expires_in_seconds).toBe(300)
    for (const user of ['u_a', 'u_b']) {
      expect(listBookingWaitlist(db, user, start).list[0].status).toBe('expired')
    }
    expect(inboxFor(db, 'u_b', 'waitlist.offered')).toHaveLength(0)
  })

  it('shortens an existing hold when a shift moves earlier and never extends it again', () => {
    const { db } = createSeededDb(cleanups)
    const at = new Date(DATE + 'T11:15:00+08:00')
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    addUser(db, 'u_a')
    join(db, 'u_a', {}, at)
    db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(fill)
    const current = () => listBookingWaitlist(db, 'u_a', at).list[0]
    expect(current().expires_in_seconds).toBe(900)
    const change = db.prepare('UPDATE time_slots SET start_time=? WHERE id=?')
    change.run('11:17', SLOT)
    expect(current()).toMatchObject({ start_time: '11:17', expires_in_seconds: 120 })
    change.run('11:45', SLOT)
    expect(current()).toMatchObject({ start_time: '11:45', expires_in_seconds: 120 })
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(1)
  })

  it('checks the displayed slot before joining a queue without changing the existing visit', () => {
    const { db } = createSeededDb(cleanups)
    const original = fillSlot(db, 'u_a', addUser(db, 'u_a'), { slotId: 't-3' })
    fillSlot(db, 'u_c', addUser(db, 'u_c'))
    const confirmation = { slot: '11:30', start: '11:30' }
    db.prepare('UPDATE time_slots SET start_time=? WHERE id=?').run('11:45', SLOT)
    expect(() => join(db, 'u_a', { confirmation })).toThrow(/时段已变化/)
    expect(listBookingWaitlist(db, 'u_a').list).toHaveLength(0)
    const entry = join(db, 'u_a', { confirmation: { ...confirmation, start: '11:45' } })
    expect(entry).toMatchObject({ status: 'waiting', position: 1 })
    expect(db.prepare('SELECT time_slot_id, status FROM bookings WHERE id=?').get(original))
      .toEqual({ time_slot_id: 't-3', status: 'pendingService' })
  })

  it('requires a fresh decision if a selected hold expires even when the seat is now public', () => {
    const { db } = createSeededDb(cleanups)
    const original = fillSlot(db, 'u_a', addUser(db, 'u_a'), { slotId: 't-3' })
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    const entry = join(db, 'u_a')
    cancelUserBooking(db, 'u_c', fill)
    db.prepare("UPDATE booking_waitlist SET expires_at='2000-01-01 00:00:00' WHERE id=?").run(entry.id)
    const move = { booking_date: DATE, time_slot_id: SLOT, previous_date: DATE, previous_slot_id: 't-3' }
    expect(() => createUserBooking(db, 'u_a', {
      store_id: STORE, booking_date: DATE, time_slot_id: SLOT, waitlist_id: entry.id,
      pet_id: 'pet_u_a', service_id: 's-001', contact_phone: 'demo'
    })).toThrow(/保留名额/)
    expect(() => rescheduleUserBooking(db, 'u_a', original, { ...move, waitlist_id: entry.id })).toThrow(/保留名额/)
    expect(db.prepare('SELECT time_slot_id FROM bookings WHERE id=?').pluck().get(original)).toBe('t-3')
    expect(rescheduleUserBooking(db, 'u_a', original, move).time_slot_id).toBe(SLOT)
  })

  it('notifies the current opening but keeps the originally requested time and names in history', () => {
    const { db } = createSeededDb(cleanups)
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    addUser(db, 'u_a')
    const original = join(db, 'u_a')
    db.prepare('UPDATE stores SET name=? WHERE id=?').run('新门店名称', STORE)
    db.prepare('UPDATE services SET title=? WHERE id=?').run('新服务名称', original.service_id)
    db.prepare('UPDATE time_slots SET start_time=? WHERE id=?').run('11:45', SLOT)
    cancelUserBooking(db, 'u_c', fill)
    const [offer] = listBookingWaitlist(db, 'u_a').list
    expect(offer).toMatchObject({ status: 'offered', start_time: '11:45', store_name: '新门店名称', service_title: '新服务名称' })
    const [message] = inboxFor(db, 'u_a', 'waitlist.offered')
    expect(message.summary).toContain('新门店名称 · ' + DATE + ' 11:45')

    db.prepare('UPDATE time_slots SET start_time=? WHERE id=?').run('11:50', SLOT)
    const [live] = listInbox(db, 'u_a', {}).list
    expect(live).toMatchObject({ waitlist_status: 'offered', source: String(original.id) })
    expect(live.summary).toContain('新门店名称 · ' + DATE + ' 11:50')

    const closed = leaveBookingWaitlist(db, 'u_a', original.id, new Date(), 'offered')
    expect(closed).toMatchObject({
      status: 'cancelled', store_name: original.store_name, service_title: original.service_title,
      start_time: original.start_time, slot_label: original.slot_label, closed_at: expect.any(String)
    })
    db.prepare('UPDATE time_slots SET label=?, start_time=? WHERE id=?').run('午间', '12:00', SLOT)
    expect(listBookingWaitlist(db, 'u_a').list).toEqual([closed])
    const [past] = listInbox(db, 'u_a', {}).list
    expect(past.waitlist_status).toBe('cancelled')
    expect(past.summary).toContain(original.store_name + ' · ' + DATE + ' 11:30')
    expect(past.summary).not.toContain('前完成预约')
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toEqual([message])
  })

  it('keeps every active queue visible and limits only closed history', () => {
    const { db } = createSeededDb(cleanups)
    addUser(db, 'u_a')
    const pause = db.prepare('INSERT INTO store_slot_limits(store_id, booking_date, time_slot_id, capacity) VALUES (?, ?, ?, 0)')
    const queue = db.prepare(`INSERT INTO booking_waitlist(user_id, store_id, store_name_snapshot, booking_date,
      time_slot_id, slot_label_snapshot, start_snapshot, service_id) VALUES ('u_a', ?, '门店', ?, ?, '11:30', '11:30', 's-001')`)
    for (let day = 1; day <= 61; day++) {
      const date = storeDay(day)
      pause.run(STORE, date, SLOT)
      queue.run(STORE, date, SLOT)
    }
    const all = () => listBookingWaitlist(db, 'u_a').list
    const week = fromWaitlist => listBookingWaitlist(db, 'u_a', new Date(), { weekOnly: true, fromWaitlist }).list
    const active = all()
    expect(active).toHaveLength(61)
    const source = active[0]
    expect(week().map(row => row.booking_date)).toEqual([6, 5, 4, 3, 2, 1].map(day => storeDay(day)))
    expect(week(String(source.id))).toEqual([source, ...week()])
    expect(week(active.at(-1).id)).toEqual(week())
    addUser(db, 'u_b')
    expect(listBookingWaitlist(db, 'u_b', new Date(), { weekOnly: true, fromWaitlist: source.id }).list).toEqual([])
    const oldest = active.at(-1)
    db.prepare("UPDATE booking_waitlist SET status='cancelled', closed_at=CURRENT_TIMESTAMP WHERE user_id='u_a' AND id<>?")
      .run(oldest.id)
    leaveBookingWaitlist(db, 'u_a', oldest.id, new Date(Date.now() + 60000), 'waiting')
    expect(week(source.id)).toEqual([])
    queue.run(STORE, DATE, SLOT)
    const mixed = all()
    expect(mixed).toHaveLength(61)
    expect(mixed[0]).toMatchObject({ booking_date: DATE, status: 'waiting', position: 1 })
    expect(mixed[1]).toMatchObject({ id: oldest.id, status: 'cancelled' })
    expect(mixed[2]).toMatchObject({ id: source.id, status: 'cancelled' })
    db.prepare("UPDATE booking_waitlist SET closed_at=NULL, created_at='2001-01-01 00:00:00' WHERE id=?").run(source.id)
    expect(all().map(row => row.id)).not.toContain(source.id)
    const linked = (user, id) => listBookingWaitlist(db, user, new Date(), { fromWaitlist: String(id) }).list
    expect(linked('u_a', source.id).at(-1)).toMatchObject({ id: source.id, status: 'cancelled' })
    expect(linked('u_a', source.id).slice(0, -1)).toEqual(all())
    expect(linked('u_a', oldest.id)).toEqual(all())
    db.prepare(`INSERT INTO booking_waitlist(user_id, store_id, store_name_snapshot, booking_date,
      time_slot_id, slot_label_snapshot, status) SELECT 'u_b', store_id, '另一家店', booking_date,
      time_slot_id, slot_label_snapshot, 'cancelled' FROM booking_waitlist WHERE user_id='u_a'`).run()
    const other = linked('u_b', source.id)
    expect(other).toHaveLength(60)
    expect(other.map(row => row.id)).not.toContain(source.id)
  })

  it('returns only the owner’s occupied slot keys for the current store week including the last day', () => {
    const { db } = createSeededDb(cleanups)
    const pet = addUser(db, 'u_a')
    const original = fillSlot(db, 'u_a', pet)
    fillSlot(db, 'u_a', pet, { date: storeDay(6), slotId: 't-1' })
    fillSlot(db, 'u_a', pet, { date: storeDay(6), slotId: 't-1' })
    fillSlot(db, 'u_a', pet, { date: storeDay(7) })
    fillSlot(db, 'u_a', pet, { date: storeDay(-1) })
    fillSlot(db, 'u_a', pet, { slotId: 't-3', status: 'cancelled' })
    fillSlot(db, 'u_b', addUser(db, 'u_b'), { slotId: 't-3' })
    const occupied = () => listBookingWaitlist(db, 'u_a').booked_slots
    const last = { store_id: STORE, booking_date: storeDay(6), time_slot_id: 't-1' }
    expect(occupied()).toEqual([{ store_id: STORE, booking_date: DATE, time_slot_id: SLOT }, last])
    cancelUserBooking(db, 'u_a', original)
    expect(occupied()).toEqual([last])
  })

  it('offers only the owner’s upcoming visits for the same branch and service, including pre-snapshot bookings', () => {
    const { db } = createSeededDb(cleanups)
    const pet = addUser(db, 'u_a')
    const original = fillSlot(db, 'u_a', pet, { slotId: 't-3' })
    const later = fillSlot(db, 'u_a', pet, { date: storeDay(3) })
    db.prepare("UPDATE bookings SET start_snapshot='' WHERE id=?").run(original)
    fillSlot(db, 'u_a', pet, { slotId: 't-3', storeId: 'store-2' })
    fillSlot(db, 'u_a', pet, { slotId: 't-3', date: storeDay(-1) })
    fillSlot(db, 'u_a', pet, { slotId: 't-1', status: 'cancelled' })
    fillSlot(db, 'u_a', pet, { slotId: 't-1', status: 'completed' })
    const differentService = fillSlot(db, 'u_a', pet, { slotId: 't-1' })
    db.prepare("UPDATE bookings SET service_id='s-002' WHERE id=?").run(differentService)
    fillSlot(db, 'u_b', addUser(db, 'u_b'), { slotId: 't-1' })
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    join(db, 'u_a')
    const current = () => listBookingWaitlist(db, 'u_a').list[0]
    expect(current()).not.toHaveProperty('reschedule_options')
    cancelUserBooking(db, 'u_c', fill)
    const options = current().reschedule_options
    expect(options.map(item => item.id)).toEqual([original, later])
    expect(options[0]).toMatchObject({ booking_date: DATE, time_slot_id: 't-3', start_time: '14:30', pet_name: '毛球' })
    expect(JSON.stringify(options)).not.toMatch(/user_id|pet_id|phone|note|coupon|price/)
    cancelUserBooking(db, 'u_a', original)
    expect(current().reschedule_options.map(item => item.id)).toEqual([later])
  })

  it('keeps a held seat after a stale confirmation and offers the old slot once on a successful retry', () => {
    const { db } = createSeededDb(cleanups)
    db.prepare("UPDATE time_slots SET capacity=1 WHERE id='t-3'").run()
    const original = fillSlot(db, 'u_a', addUser(db, 'u_a'), { slotId: 't-3' })
    addUser(db, 'u_b')
    const next = join(db, 'u_b', { time_slot_id: 't-3' })
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    const entry = join(db, 'u_a')
    cancelUserBooking(db, 'u_c', fill)
    const move = {
      booking_date: DATE, time_slot_id: SLOT, previous_date: DATE, previous_slot_id: 't-3',
      previous_start: '14:30', waitlist_id: entry.id, confirmation: { slot: '11:30', start: '11:30' }
    }
    const submit = changes => rescheduleUserBooking(db, 'u_a', original, { ...move, ...changes })
    expect(() => submit({ previous_start: '14:00' })).toThrow('booking has changed')
    expect(() => submit({ confirmation: { slot: '11:30', start: '12:00' } })).toThrow('time slot has changed')
    expect(detail(db, 'u_a', entry.id).status).toBe('offered')
    expect(detail(db, 'u_b', next.id).status).toBe('waiting')
    expect(submit().id).toBe(original)
    expect(submit().id).toBe(original)
    expect(detail(db, 'u_b', next.id).status).toBe('offered')
    expect(inboxFor(db, 'u_b', 'waitlist.offered')).toHaveLength(1)
    expect(listBookingWaitlist(db, 'u_a').list[0]).not.toHaveProperty('reschedule_options')
  })

  it.each([false, true])('applies a held seat to a rescheduled visit without reserving two seats (paused=%s)', paused => {
    const { db } = createSeededDb(cleanups)
    const original = fillSlot(db, 'u_a', addUser(db, 'u_a'), { slotId: 't-3' })
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    const entry = join(db, 'u_a')
    cancelUserBooking(db, 'u_c', fill)
    if (paused) pauseWithHold(db)
    rescheduleUserBooking(db, 'u_a', original, {
      booking_date: DATE, time_slot_id: SLOT, previous_date: DATE, previous_slot_id: 't-3', waitlist_id: entry.id
    })
    expect(slotAt(db)).toMatchObject({ used: 1, held: 0, remaining: 0 })
    expect(detail(db, 'u_a', entry.id)).toMatchObject({ status: 'booked', booking_id: original })
  })

  it('lists a newly released seat and the matching private notice on the first inbox read', () => {
    const { db } = createSeededDb(cleanups)
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    addUser(db, 'u_a')
    join(db, 'u_a')
    db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(fill)
    const result = listInbox(db, 'u_a', {})
    expect(result.list[0].event).toBe('waitlist.offered')
    expect(result.tasks.seats).toEqual({ count: 1, deadline: expect.any(String) })
    expect(inboxSummary(db, 'u_c').tasks.seats).toBeNull()
    db.prepare("INSERT INTO inbox(user_id, event, source, summary) VALUES ('u_c', 'waitlist.offered', ?, '旧通知')")
      .run(result.list[0].source)
    const [unlinked] = listInbox(db, 'u_c', {}).list
    expect(unlinked.waitlist_status).toBeNull()
    expect(unlinked.summary).not.toContain(DATE)
    db.prepare("UPDATE booking_waitlist SET expires_at=NULL WHERE user_id='u_a'").run()
    const refreshed = listInbox(db, 'u_a', {})
    expect(refreshed.list[0].waitlist_status).toBe('expired')
    expect(refreshed.tasks.seats).toBeNull()
  })

  it('hands an unclaimed offer to the next waiter when the first one leaves', () => {
    const { db } = createSeededDb(cleanups)
    addUser(db, 'u_a')
    addUser(db, 'u_b')
    const petC = addUser(db, 'u_c')
    const fill = fillSlot(db, 'u_c', petC)
    const first = join(db, 'u_a')
    const second = join(db, 'u_b')
    cancelUserBooking(db, 'u_c', fill)
    expect(detail(db, 'u_a', first.id).status).toBe('offered')

    const left = leaveBookingWaitlist(db, 'u_a', first.id)
    expect(left.status).toBe('cancelled')
    expect(detail(db, 'u_b', second.id).status).toBe('offered')
    expect(slotAt(db)).toMatchObject({ used: 0, held: 1, waiting: 0, remaining: 0, isAvailable: false })
    expect(() => leaveBookingWaitlist(db, 'u_a', first.id)).toThrow('候补已结束，无需取消')
  })

  it('offers seats freed by rescheduling, an administered cancellation or a larger daily limit', () => {
    const { db } = createSeededDb(cleanups)
    addUser(db, 'u_a')
    const petC = addUser(db, 'u_c')
    const fill = fillSlot(db, 'u_c', petC)
    const first = join(db, 'u_a')

    rescheduleUserBooking(db, 'u_c', fill, {
      booking_date: DATE, time_slot_id: 't-3', previous_date: DATE, previous_slot_id: SLOT
    })
    expect(detail(db, 'u_a', first.id).status).toBe('offered')

    db.prepare("UPDATE booking_waitlist SET status='expired' WHERE id=?").run(first.id)
    const secondFill = fillSlot(db, 'u_c', petC)
    const again = join(db, 'u_a')
    updateAdminBookingStatus(db, secondFill, { status: 'cancelled' })
    expect(detail(db, 'u_a', again.id).status).toBe('offered')

    db.prepare("UPDATE booking_waitlist SET status='expired' WHERE id=?").run(again.id)
    fillSlot(db, 'u_c', petC)
    const third = join(db, 'u_a')
    const day = schedule(db, { date: DATE, store_id: STORE })
    const changed = changeLimit(db, {
      store_id: STORE, date: DATE, slot_id: SLOT, capacity: 2,
      previous: previousOf(day.slots.find(item => item.id === SLOT))
    })
    expect(detail(db, 'u_a', third.id).status).toBe('offered')
    const current = changed.slots.find(item => item.id === SLOT)
    expect(current).toMatchObject({ capacity: 2, used: 1, held: 1, remaining: 0 })

    expect(() => changeLimit(db, {
      store_id: STORE, date: DATE, slot_id: SLOT, capacity: 1, previous: previousOf(current)
    })).toThrow('候补保留名额')
  })

  it('publishes availability without letting a walk-in cut ahead of an expired offer', () => {
    const { db } = createSeededDb(cleanups)
    addUser(db, 'u_a')
    addUser(db, 'u_b')
    const petC = addUser(db, 'u_c')
    const fill = fillSlot(db, 'u_c', petC)
    const first = join(db, 'u_a')
    const second = join(db, 'u_b')
    cancelUserBooking(db, 'u_c', fill)

    db.prepare("UPDATE booking_waitlist SET expires_at='2000-01-01 00:00:00' WHERE id=?").run(first.id)
    const slots = getStoreSlots(db, STORE, { date: DATE, serviceId: 's-001' }).list
    expect(slots.find(item => item.id === SLOT)).toMatchObject({ remaining: 0, waiting: 0 })
    expect(detail(db, 'u_a', first.id).status).toBe('expired')
    expect(detail(db, 'u_b', second.id).status).toBe('offered')

    expect(() => createUserBooking(db, 'u_c', {
      pet_id: petC, service_id: 's-001', store_id: STORE, time_slot_id: SLOT,
      booking_date: DATE, contact_phone: '13800000001'
    })).toThrow('time slot is full')
  })

  it('keeps records referenced by a queue and archives them instead of deleting', () => {
    const { db } = createSeededDb(cleanups)
    addUser(db, 'u_a')
    const petC = addUser(db, 'u_c')
    fillSlot(db, 'u_c', petC)
    const entry = join(db, 'u_a')

    const store = deleteAdminStore(db, STORE)
    expect(store.status).toBe('inactive')
    expect(db.prepare('SELECT status FROM booking_waitlist WHERE store_id=?').pluck().get(STORE)).toBe('expired')
    expect(db.prepare('SELECT status FROM stores WHERE id=?').get(STORE).status).toBe('inactive')

    const slot = deleteAdminTimeSlot(db, SLOT)
    expect(slot.is_enabled).toBe(false)
    expect(db.prepare('SELECT COUNT(*) AS n FROM booking_waitlist WHERE store_id=?').get(STORE).n).toBe(1)
    const inbox = listInbox(db, 'u_a', {})
    expect(inbox.unread).toBe(1)
    expect(inbox.list[0]).toMatchObject({ event: 'waitlist.closed', source: String(entry.id) })
    expect(inbox.list[0].summary).toContain('门店已暂停营业')
    expect(listBookingWaitlist(db, 'u_a').list[0]).toMatchObject({
      status_label: '已结束', close_reason: '门店已暂停营业'
    })
    expect(inboxFor(db, 'u_a', 'waitlist.closed')).toHaveLength(1)
    expect(inboxFor(db, 'u_c', 'waitlist.closed')).toHaveLength(0)
  })

  it('keeps the earliest cutoff across consecutive edits and closes holds on disabling a shift', () => {
    const { db } = createSeededDb(cleanups)
    vi.useFakeTimers({ toFake: ['Date'] })
    cleanups.push(() => vi.useRealTimers())
    vi.setSystemTime(new Date(DATE + 'T11:15:00+08:00'))
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    addUser(db, 'u_a')
    const entry = join(db, 'u_a')
    cancelUserBooking(db, 'u_c', fill)
    const slot = getAdminTimeSlots(db).find(item => item.id === SLOT)
    const earlier = updateAdminTimeSlot(db, SLOT, { ...slot, start_time: '11:17' })
    const moved = listInbox(db, 'u_a', {}).list[0]
    expect(moved).toMatchObject({ event: 'waitlist.time', source: String(entry.id) })
    expect(moved.summary).toContain('11:30 调整至 11:17')
    const restored = updateAdminTimeSlot(db, SLOT, { ...earlier, start_time: slot.start_time })
    expect(inboxSummary(db, 'u_a').tasks.seats.deadline).toBe(DATE + ' 03:17:00')
    expect(listInbox(db, 'u_a', {}).list[1].summary).toContain('当前开场 11:30')
    expect(listInbox(db, 'u_a', {}).list[1].summary).toContain('11:17 前完成预约')
    const disabled = deleteAdminTimeSlot(db, SLOT, restored.revision)
    updateAdminTimeSlot(db, SLOT, { ...disabled, is_enabled: true })
    expect(detail(db, 'u_a', entry.id).status).toBe('expired')
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(1)
    expect(inboxFor(db, 'u_a', 'waitlist.time')).toHaveLength(2)
    const messages = listInbox(db, 'u_a', {}).list
    expect(messages[0].event).toBe('waitlist.closed')
    expect(messages[0].summary).toContain('时段已停用')
    expect(messages.at(-1)).toMatchObject({ event: 'waitlist.offered', waitlist_status: 'expired', close_reason: '时段已停用' })
    expect(messages.at(-1).summary).not.toContain('前完成预约')
  })

  it('upgrades existing queues and slot revisions without losing active places or old history', () => {
    const { db } = createSeededDb(cleanups)
    fillSlot(db, 'u_c', addUser(db, 'u_c'))
    addUser(db, 'u_a')
    const old = join(db, 'u_a')
    leaveBookingWaitlist(db, 'u_a', old.id)
    const current = join(db, 'u_a')
    db.exec('ALTER TABLE booking_waitlist DROP COLUMN close_reason; ALTER TABLE time_slots DROP COLUMN revision')
    migrate(db)
    const [queued, cancelled] = listBookingWaitlist(db, 'u_a').list
    expect(queued).toMatchObject({ id: current.id, position: 1 })
    expect(cancelled).toMatchObject({ id: old.id, status_label: '已取消' })
    expect(cancelled).not.toHaveProperty('close_reason')
    deleteAdminTimeSlot(db, SLOT, 0)
    migrate(db)
    expect(getAdminTimeSlots(db).find(slot => slot.id === SLOT).revision).toBe(1)
    expect(listBookingWaitlist(db, 'u_a').list[0].close_reason).toBe('时段已停用')
    expect(inboxFor(db, 'u_a', 'waitlist.closed')).toHaveLength(1)
  })

  it('ends a queue when moved past opening without reviving other queues that already ended by time', () => {
    const { db } = createSeededDb(cleanups)
    vi.useFakeTimers({ toFake: ['Date'] })
    cleanups.push(() => vi.useRealTimers())
    vi.setSystemTime(new Date(DATE + 'T11:15:00+08:00'))
    fillSlot(db, 'u_c', addUser(db, 'u_c'))
    addUser(db, 'u_a')
    addUser(db, 'u_b')
    join(db, 'u_a')
    const slot = getAdminTimeSlots(db).find(item => item.id === SLOT)
    const early = updateAdminTimeSlot(db, SLOT, { ...slot, start_time: '11:10' })
    expect(listBookingWaitlist(db, 'u_a').list[0].close_reason).toBe('开场时间已提前，场次已开始')
    expect(inboxFor(db, 'u_a', 'waitlist.closed')).toHaveLength(1)
    expect(inboxFor(db, 'u_a', 'waitlist.time')).toHaveLength(0)
    const restored = updateAdminTimeSlot(db, SLOT, { ...early, start_time: '11:30' })
    join(db, 'u_b')
    vi.setSystemTime(new Date(DATE + 'T11:31:00+08:00'))
    updateAdminTimeSlot(db, SLOT, { ...restored, start_time: '11:50' })
    expect(listBookingWaitlist(db, 'u_b').list[0]).toMatchObject({ status: 'expired', status_label: '已过期' })
    expect(listInbox(db, 'u_b', {}).list).toEqual([])
  })

  it('rechecks an earlier opening as a shortened hold becomes a closure and then expires naturally', async () => {
    const { app, db, ctx } = createSeededApp(cleanups)
    vi.useFakeTimers({ toFake: ['Date'] })
    cleanups.push(() => vi.useRealTimers())
    vi.setSystemTime(new Date(DATE + 'T11:15:00+08:00'))
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    addUser(db, 'u_a')
    const entry = join(db, 'u_a')
    cancelUserBooking(db, 'u_c', fill)
    const slot = getAdminTimeSlots(db).find(item => item.id === SLOT)
    const change = review => request(app).put('/api/admin/time-slots/' + SLOT)
      .send({ ...slot, start_time: '11:17', waitlist_review: review }).set('x-admin-key', ctx.adminKey)
    const earlier = await change('check').expect(409)
    expect(earlier.body.data).toMatchObject({ customers: 1, held: 1, shortened: 1, ending: 0 })
    expect(inboxSummary(db, 'u_a').tasks.seats.deadline).toBe(DATE + ' 03:30:00')
    vi.setSystemTime(new Date(DATE + 'T11:17:00+08:00'))
    const closing = await change(earlier.body.data.review).expect(409)
    expect(closing.body.data).toMatchObject({ customers: 1, held: 1, shortened: 0, ending: 1 })
    expect(detail(db, 'u_a', entry.id).status).toBe('offered')
    vi.setSystemTime(new Date(DATE + 'T11:30:00+08:00'))
    const empty = await change(closing.body.data.review).expect(409)
    expect(empty.body.data).toMatchObject({ customers: 0, held: 0, shortened: 0, ending: 0 })
    expect(getAdminTimeSlots(db).find(item => item.id === SLOT)).toEqual(slot)
    await change(empty.body.data.review).expect(200)
    expect(listBookingWaitlist(db, 'u_a').list[0].status_label).toBe('已过期')
    expect(inboxFor(db, 'u_a', 'waitlist.closed')).toHaveLength(0)
    expect(inboxFor(db, 'u_a', 'waitlist.time')).toHaveLength(0)
  })

  it('reviews who loses a place again after a same-size queue change and commits only the approved snapshot', async () => {
    const { app, db, ctx } = createSeededApp(cleanups)
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    for (const id of ['u_a', 'u_b', 'u_d']) addUser(db, id)
    const first = join(db, 'u_a')
    const second = join(db, 'u_b')
    cancelUserBooking(db, 'u_c', fill)
    const remove = review => request(app).delete('/api/admin/time-slots/' + SLOT)
      .query({ revision: 0, waitlist_review: review }).set('x-admin-key', ctx.adminKey)
    const preview = await remove('check').expect(409)
    expect(preview.body).toMatchObject({ code: 40913, data: { customers: 2, waiting: 1, held: 1, ending: 2 } })
    expect(preview.body.data).not.toHaveProperty('entries')
    expect(JSON.stringify(preview.body)).not.toContain('u_a')
    expect(detail(db, 'u_a', first.id).status).toBe('offered')
    leaveBookingWaitlist(db, 'u_b', second.id)
    join(db, 'u_d')
    const changed = await remove(preview.body.data.review).expect(409)
    expect(changed.body.data.review).not.toEqual(preview.body.data.review)
    expect(changed.body.data).toMatchObject({ waiting: 1, held: 1, ending: 2 })
    expect(inboxFor(db, 'u_a', 'waitlist.closed')).toEqual([])
    await remove(changed.body.data.review).expect(200)
    await remove(changed.body.data.review).expect(409)
    expect(inboxFor(db, 'u_a', 'waitlist.closed')).toHaveLength(1)
    expect(inboxFor(db, 'u_b', 'waitlist.closed')).toHaveLength(0)
    expect(inboxFor(db, 'u_d', 'waitlist.closed')).toHaveLength(1)
  })

  it('rechecks the next customer for a released service hold even when the closing queue is unchanged', async () => {
    const { app, db, ctx } = createSeededApp(cleanups)
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    for (const id of ['u_a', 'u_b', 'u_d', 'u_e']) addUser(db, id)
    const first = join(db, 'u_a')
    const second = join(db, 'u_b', { service_id: 's-002' })
    const third = join(db, 'u_d', { service_id: 's-002' })
    cancelUserBooking(db, 'u_c', fill)
    const retire = review => request(app).delete('/api/admin/services/' + first.service_id)
      .query({ waitlist_review: review }).set('x-admin-key', ctx.adminKey)
    const preview = await retire('check').expect(409)
    expect(preview.body.data).toMatchObject({
      customers: 2, held: 1, waiting: 0, ending: 1, promoted: 1,
      sessions: [{ store_id: STORE, booking_date: DATE, start_time: '11:30', held: 1, ending: 1, promoted: 1,
        after: { waiting: 1, remaining: 0 } }]
    })
    expect(JSON.stringify(preview.body.data)).not.toMatch(/u_a|u_b|u_d|entries|user_id/)
    expect(inboxFor(db, 'u_b', 'waitlist.offered')).toHaveLength(0)
    leaveBookingWaitlist(db, 'u_b', second.id)
    join(db, 'u_e', { service_id: 's-002' })
    const changed = await retire(preview.body.data.review).expect(409)
    expect(changed.body.data).toMatchObject({ customers: 2, sessions: preview.body.data.sessions })
    expect(changed.body.data.review).not.toBe(preview.body.data.review)
    expect(detail(db, 'u_a', first.id).status).toBe('offered')
    expect(detail(db, 'u_d', third.id).status).toBe('waiting')
    expect(inboxFor(db, 'u_a', 'waitlist.closed')).toHaveLength(0)
    await retire(changed.body.data.review).expect(200)
    expect(inboxFor(db, 'u_a', 'waitlist.closed')).toHaveLength(1)
    expect(inboxFor(db, 'u_d', 'waitlist.offered')).toHaveLength(1)
    expect(detail(db, 'u_d', third.id).status).toBe('offered')
  })

  it('reviews only default-capacity promotions, grouping days and counting each recipient once', async () => {
    const { app, db, ctx } = createSeededApp(cleanups)
    const pet = addUser(db, 'u_c')
    addUser(db, 'u_a')
    addUser(db, 'u_b')
    const later = storeDay(3)
    for (const date of [later, DATE]) {
      fillSlot(db, 'u_c', pet, { date })
      join(db, 'u_a', { booking_date: date })
    }
    const last = join(db, 'u_b')
    const other = fillSlot(db, 'u_c', pet, { storeId: 'store-2' })
    db.prepare("INSERT INTO store_slot_limits VALUES('store-2', ?, 't-2', 1)").run(DATE)
    const untouched = join(db, 'u_b', { store_id: 'store-2' })
    const slot = getAdminTimeSlots(db).find(item => item.id === SLOT)
    const expand = (review, changes = {}) => request(app).put('/api/admin/time-slots/' + SLOT)
      .send({ ...slot, capacity: 2, waitlist_review: review, ...changes }).set('x-admin-key', ctx.adminKey)
    const preview = await expand('check').expect(409)
    expect(preview.body.data).toMatchObject({
      customers: 1, waiting: 3, promoted: 2, ending: 0, shortened: 0,
      sessions: [
        { store_id: STORE, booking_date: DATE, waiting: 2, promoted: 1, after: { waiting: 1, remaining: 0 } },
        { store_id: STORE, booking_date: later, waiting: 1, promoted: 1, after: { waiting: 0, remaining: 0 } }
      ]
    })
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(0)
    expect(getAdminTimeSlots(db).find(item => item.id === SLOT)).toEqual(slot)
    const moved = await expand(preview.body.data.review, { start_time: '11:35' }).expect(409)
    expect(moved.body.data).toMatchObject({ customers: 2, waiting: 4, promoted: 2 })
    expect(moved.body.data.sessions).toHaveLength(3)
    leaveBookingWaitlist(db, 'u_b', last.id)
    join(db, 'u_b')
    const updated = await expand(preview.body.data.review).expect(409)
    expect(updated.body.data.sessions).toEqual(preview.body.data.sessions)
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(0)
    await expand(updated.body.data.review).expect(200)
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(2)
    expect(inboxFor(db, 'u_a', 'waitlist.time')).toHaveLength(0)
    expect(inboxFor(db, 'u_b', 'waitlist.offered')).toHaveLength(0)
    expect(detail(db, 'u_b', untouched.id).status).toBe('waiting')
    expect(slotAt(db)).toMatchObject({ held: 1, waiting: 1, remaining: 0 })
    cancelUserBooking(db, 'u_c', other)
    expect(detail(db, 'u_b', untouched.id).status).toBe('offered')
  })

  it('starts new holds at confirmation and excludes unrelated expiry on an overridden shift', async () => {
    const { app, db, ctx } = createSeededApp(cleanups)
    vi.useFakeTimers({ toFake: ['Date'] })
    cleanups.push(() => vi.useRealTimers())
    vi.setSystemTime(new Date(DATE + 'T09:00:00+08:00'))
    const pet = addUser(db, 'u_c')
    for (const id of ['u_a', 'u_b', 'u_d']) addUser(db, id)
    fillSlot(db, 'u_c', pet)
    join(db, 'u_a')
    const other = fillSlot(db, 'u_c', pet, { storeId: 'store-2' })
    db.prepare("INSERT INTO store_slot_limits VALUES('store-2', ?, 't-2', 1)").run(DATE)
    join(db, 'u_b', { store_id: 'store-2' })
    join(db, 'u_d', { store_id: 'store-2' })
    cancelUserBooking(db, 'u_c', other)
    const slot = getAdminTimeSlots(db).find(item => item.id === SLOT)
    const expand = review => request(app).put('/api/admin/time-slots/' + SLOT)
      .send({ ...slot, capacity: 3, waitlist_review: review }).set('x-admin-key', ctx.adminKey)
    const preview = await expand('check').expect(409)
    expect(preview.body.data).toMatchObject({ customers: 1, promoted: 1,
      sessions: [{ store_id: STORE, after: { remaining: 1, waiting: 0 } }] })
    vi.setSystemTime(new Date(DATE + 'T09:35:00+08:00'))
    await expand(preview.body.data.review).expect(200)
    expect(inboxSummary(db, 'u_a').tasks.seats.deadline).toBe(DATE + ' 02:05:00')
    expect(slotAt(db)).toMatchObject({ held: 1, waiting: 0, remaining: 1 })
    expect(inboxFor(db, 'u_d', 'waitlist.offered')).toHaveLength(1)
  })

  it('rolls back a closure and its notices together, skipping offers past their deadline on retry', () => {
    const { db } = createSeededDb(cleanups)
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    addUser(db, 'u_a')
    addUser(db, 'u_b')
    const first = join(db, 'u_a')
    const second = join(db, 'u_b')
    cancelUserBooking(db, 'u_c', fill)
    db.exec(`CREATE TEMP TRIGGER reject_closure BEFORE INSERT ON inbox WHEN NEW.event='waitlist.closed'
      BEGIN SELECT RAISE(ABORT, 'closure failed'); END;`)
    expect(() => deleteAdminTimeSlot(db, SLOT, 0)).toThrow('closure failed')
    expect(detail(db, 'u_a', first.id).status).toBe('offered')
    expect(detail(db, 'u_b', second.id).status).toBe('waiting')
    db.exec('DROP TRIGGER reject_closure')
    db.prepare("UPDATE booking_waitlist SET expires_at='2000-01-01 00:00:00' WHERE id=?").run(first.id)
    deleteAdminTimeSlot(db, SLOT, 0)
    expect(inboxFor(db, 'u_a', 'waitlist.closed')).toHaveLength(0)
    expect(inboxFor(db, 'u_b', 'waitlist.closed')).toHaveLength(1)
    expect(inboxFor(db, 'u_b', 'waitlist.offered')).toHaveLength(0)
  })

  it.each([false, true])('skips a retired service on cancellation and transfers existing holds immediately (held=%s)', held => {
    const { db } = createSeededDb(cleanups)
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    addUser(db, 'u_a')
    addUser(db, 'u_b')
    const first = join(db, 'u_a')
    const second = join(db, 'u_b', { service_id: 's-002' })
    if (held) cancelUserBooking(db, 'u_c', fill)
    deleteAdminService(db, first.service_id)
    if (!held) cancelUserBooking(db, 'u_c', fill)
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(held ? 1 : 0)
    expect(detail(db, 'u_a', first.id).status).toBe('expired')
    expect(detail(db, 'u_b', second.id).status).toBe('offered')
    expect(inboxFor(db, 'u_b', 'waitlist.offered')).toHaveLength(1)
    expect(listBookingWaitlist(db, 'u_a').list[0].close_reason).toBe('服务已下架')
    expect(inboxFor(db, 'u_a', 'waitlist.closed')).toHaveLength(1)
    expect(inboxFor(db, 'u_b', 'waitlist.closed')).toHaveLength(0)
  })

  it('rolls back a catalog capacity edit if the new hold cannot be delivered', () => {
    const { db } = createSeededDb(cleanups)
    fillSlot(db, 'u_c', addUser(db, 'u_c'))
    addUser(db, 'u_a')
    const entry = join(db, 'u_a')
    const readSlot = () => getAdminTimeSlots(db).find(item => item.id === SLOT)
    const before = readSlot()
    const expand = () => updateAdminTimeSlot(db, SLOT, { ...before, capacity: before.capacity + 1 })
    db.exec(`CREATE TEMP TRIGGER reject_notice BEFORE INSERT ON inbox WHEN NEW.event='waitlist.offered'
      BEGIN SELECT RAISE(ABORT, 'notice failed'); END;`)
    expect(expand).toThrow('notice failed')
    expect(readSlot()).toEqual(before)
    expect(detail(db, 'u_a', entry.id).status).toBe('waiting')
    db.exec('DROP TRIGGER reject_notice')
    expand()
    expect(detail(db, 'u_a', entry.id).status).toBe('offered')
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(1)
  })

  it('protects upcoming bookings and holds at every branch when reducing the default capacity', () => {
    const { db } = createSeededDb(cleanups)
    const pet = addUser(db, 'u_c')
    addUser(db, 'u_a')
    const later = storeDay(9)
    const fill = { date: later, storeId: 'store-2' }
    fillSlot(db, 'u_c', pet, fill)
    const entry = join(db, 'u_a', { booking_date: later, store_id: 'store-2' })
    const slot = getAdminTimeSlots(db).find(item => item.id === SLOT)
    const expanded = updateAdminTimeSlot(db, SLOT, { ...slot, capacity: 2 })
    const shrink = () => updateAdminTimeSlot(db, SLOT, { ...expanded, capacity: 1 })
    expect(shrink).toThrow(later + ' ' + slot.start_time)
    expect(getAdminTimeSlots(db).find(item => item.id === SLOT)).toEqual(expanded)
    expect(detail(db, 'u_a', entry.id).status).toBe('offered')
    db.prepare("INSERT INTO store_slot_limits VALUES ('store-2', ?, ?, 2)").run(later, SLOT)

    const current = fillSlot(db, 'u_c', pet)
    fillSlot(db, 'u_c', pet)
    expect(shrink).toThrow(/已约 2 位/)
    cancelUserBooking(db, 'u_c', current)
    for (let i = 0; i < 2; i++) fillSlot(db, 'u_c', pet, { date: storeDay(-1) })
    expect(shrink().capacity).toBe(1)
    expect(detail(db, 'u_a', entry.id).status).toBe('offered')
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(1)
  })

  it('honors a valid hold after a legacy reduction left the slot over capacity', () => {
    const { db } = createSeededDb(cleanups)
    const pet = addUser(db, 'u_a')
    const original = fillSlot(db, 'u_a', pet, { slotId: 't-1' })
    fillSlot(db, 'u_c', addUser(db, 'u_c'))
    const entry = join(db, 'u_a')
    const slot = getAdminTimeSlots(db).find(item => item.id === SLOT)
    updateAdminTimeSlot(db, SLOT, { ...slot, capacity: 2 })
    db.prepare('UPDATE time_slots SET capacity=1 WHERE id=?').run(SLOT)
    expect(slotAt(db)).toMatchObject({ used: 1, held: 1, remaining: 0 })
    rescheduleUserBooking(db, 'u_a', original, {
      booking_date: DATE, time_slot_id: SLOT, previous_date: DATE, previous_slot_id: 't-1', waitlist_id: entry.id
    })
    expect(slotAt(db)).toMatchObject({ used: 2, held: 0, remaining: 0 })
    expect(detail(db, 'u_a', entry.id)).toEqual({ status: 'booked', booking_id: original })
  })

  it('promotes waiters when a weekly batch raises capacity', () => {
    const { db } = createSeededDb(cleanups)
    addUser(db, 'u_a')
    const petC = addUser(db, 'u_c')
    fillSlot(db, 'u_c', petC)
    const entry = join(db, 'u_a')
    const day = schedule(db, { date: DATE, store_id: STORE })
    changeWeekLimits(db, {
      store_id: STORE, date: DATE, capacity: 2,
      items: [{ date: DATE, slot_id: SLOT, previous: previousOf(day.slots.find(item => item.id === SLOT)) }]
    })
    expect(detail(db, 'u_a', entry.id).status).toBe('offered')
  })

  it('summarizes live branch demand after expiry, including paused queues and excluding other weeks', async () => {
    const { app, db, ctx } = createSeededApp(cleanups)
    const pet = addUser(db, 'u_c')
    addUser(db, 'u_a')
    addUser(db, 'u_b')
    const load = async () => {
      const res = await request(app).get('/api/admin/dashboard').query({ end: storeDay(-8) })
        .set('x-admin-key', ctx.adminKey).expect(200)
      return res.body.data.demand
    }
    expect(await load()).toEqual([])
    const fill = fillSlot(db, 'u_c', pet)
    join(db, 'u_a')
    join(db, 'u_b')
    fillSlot(db, 'u_c', pet, { date: storeDay(7) })
    join(db, 'u_b', { booking_date: storeDay(7) })
    fillSlot(db, 'u_c', pet, { storeId: 'store-2' })
    join(db, 'u_b', { store_id: 'store-2' })
    db.prepare("INSERT INTO store_slot_limits VALUES ('store-2', ?, ?, 0)").run(DATE, SLOT)
    const branches = await load()
    expect(branches).toMatchObject([
      { id: STORE, waiting: 2, held: 0, expandable: 2 },
      { id: 'store-2', waiting: 1, held: 0, expandable: 0 }
    ])
    expect(branches[0].days).toHaveLength(7)
    expect(branches[0].days[1]).toEqual({ date: DATE, waiting: 2, held: 0 })
    expect(JSON.stringify(branches)).not.toMatch(/user_id|pet_id|phone|booking_id|u_a|u_b/)
    db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(fill)
    expect((await load())[0]).toMatchObject({ id: STORE, waiting: 1, held: 1, expandable: 1 })
    db.exec("UPDATE booking_waitlist SET expires_at='2000-01-01 00:00:00' WHERE status='offered'")
    db.exec("UPDATE stores SET status='inactive' WHERE id='store-2'")
    expect(await load()).toMatchObject([{ id: STORE, waiting: 0, held: 1, expandable: 0 }])
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(1)
    expect(inboxFor(db, 'u_b', 'waitlist.offered')).toHaveLength(1)
  })

  it('recomputes per-shift demand inside the transaction and agrees with the public week', () => {
    const { db } = createSeededDb(cleanups)
    const later = storeDay(2)
    const pet = addUser(db, 'u_c')
    for (const date of [DATE, later]) fillSlot(db, 'u_c', pet, { date })
    for (const id of ['u_a', 'u_b', 'u_d']) {
      addUser(db, id)
      join(db, id)
    }
    join(db, 'u_a', { booking_date: later })
    const { week } = schedule(db, { date: DATE, store_id: STORE })
    const items = [week[1], week[2]].map(day => ({
      date: day.date, slot_id: SLOT, previous: day.slots.find(s => s.id === SLOT)
    }))
    const apply = () => changeWeekLimits(db, { date: DATE, store_id: STORE, items, max_extra: 2 })
    const saved = apply()
    expect(saved.week[1].slots.find(s => s.id === SLOT)).toMatchObject({ capacity: 3, held: 2, waiting: 1, remaining: 0 })
    expect(saved.week[2].slots.find(s => s.id === SLOT)).toMatchObject({ capacity: 2, held: 1, waiting: 0, remaining: 0 })
    expect(() => apply()).toThrow(/变化/)
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(2)
    expect(inboxFor(db, 'u_b', 'waitlist.offered')).toHaveLength(1)
    expect(inboxFor(db, 'u_d', 'waitlist.offered')).toHaveLength(0)
    const publicWeek = getStoreSlots(db, STORE, { date: DATE, serviceId: 's-001', week: '1' })
    const publicSlot = publicWeek.list.find(s => s.id === SLOT)
    expect(publicSlot).toMatchObject({ remaining: 0, isAvailable: false })
    expect(publicSlot).not.toHaveProperty('revision')
    expect(publicWeek.week[1].remaining).toBe(saved.week[1].available)
    expect(publicWeek.week[2].remaining).toBe(saved.week[2].available)
    const expanded = changeLimit(db, { store_id: STORE, date: DATE, slot_id: SLOT, capacity: 5,
      previous: saved.slots.find(s => s.id === SLOT) })
    expect(expanded.slots.find(s => s.id === SLOT)).toMatchObject({ held: 3, waiting: 0, remaining: 1 })
    expect(getStoreSlots(db, STORE, { date: DATE, serviceId: 's-001' }).list.find(s => s.id === SLOT))
      .toMatchObject({ remaining: 1, isAvailable: true })
  })

  it('rolls back capacity, revisions, offers and notifications if a later notification fails', () => {
    const { db } = createSeededDb(cleanups)
    const pet = addUser(db, 'u_c')
    for (const [date, id] of [[DATE, 'u_a'], [storeDay(2), 'u_b']]) {
      fillSlot(db, 'u_c', pet, { date })
      addUser(db, id)
      join(db, id, { booking_date: date })
    }
    const read = () => schedule(db, { date: DATE, store_id: STORE }).week.slice(1, 3)
    const before = read()
    const items = before.map(day => ({ date: day.date, slot_id: SLOT, previous: day.slots.find(s => s.id === SLOT) }))
    db.exec(`CREATE TEMP TRIGGER reject_notice BEFORE INSERT ON inbox
      WHEN NEW.user_id='u_b' AND NEW.event='waitlist.offered'
      BEGIN SELECT RAISE(ABORT, 'notice failed'); END;`)
    const publish = () => changeWeekLimits(db, { date: DATE, store_id: STORE, items, max_extra: 1 })
    expect(publish).toThrow('notice failed')
    expect(read()).toEqual(before)
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(0)
    db.exec('DROP TRIGGER reject_notice')
    publish()
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(1)
    expect(inboxFor(db, 'u_b', 'waitlist.offered')).toHaveLength(1)
  })

  it('rejects stale single and batch previews even if the last queue has the same size again', () => {
    const { db } = createSeededDb(cleanups)
    const later = storeDay(2)
    const pet = addUser(db, 'u_c')
    addUser(db, 'u_a')
    addUser(db, 'u_b')
    for (const date of [DATE, later]) fillSlot(db, 'u_c', pet, { date })
    join(db, 'u_a')
    const entry = join(db, 'u_a', { booking_date: later })
    const read = () => schedule(db, { date: later, store_id: STORE })
    const { week } = read()
    const items = [week[1], week[2]].map(day => ({
      date: day.date, slot_id: SLOT, previous: day.slots.find(s => s.id === SLOT)
    }))
    const previous = items[1].previous
    leaveBookingWaitlist(db, 'u_a', entry.id)
    const change = () => changeLimit(db, { store_id: STORE, date: later, previous, slot_id: SLOT, capacity: 2 })
    expect(change).toThrow(/变化/)
    join(db, 'u_b', { booking_date: later })
    const current = read().slots.find(s => s.id === SLOT)
    expect(current.waiting).toBe(previous.waiting)
    expect(current.revision).toBeGreaterThan(previous.revision)
    expect(change).toThrow(/变化/)
    for (const action of [{ capacity: 2 }, { max_extra: 1 }]) {
      expect(() => changeWeekLimits(db, { date: DATE, store_id: STORE, items, ...action })).toThrow(/变化/)
    }
    expect(slotAt(db)).toMatchObject({ capacity: 1, waiting: 1, held: 0 })
    expect(inboxFor(db, 'u_a', 'waitlist.offered')).toHaveLength(0)
    expect(inboxFor(db, 'u_b', 'waitlist.offered')).toHaveLength(0)
  })

  it('only withdraws a specified queue after booking a different opening and tolerates retries', () => {
    const { db } = createSeededDb(cleanups)
    const pet = addUser(db, 'u_a')
    addUser(db, 'u_b')
    fillSlot(db, 'u_c', addUser(db, 'u_c'))
    const original = join(db, 'u_a')
    const other = join(db, 'u_b')
    const payload = {
      pet_id: pet, service_id: 's-001', store_id: STORE, time_slot_id: 't-1', booking_date: DATE,
      contact_phone: db.prepare('SELECT phone FROM users WHERE id=?').pluck().get('u_a')
    }
    createUserBooking(db, 'u_a', { ...payload, booking_date: storeDay(2) })
    expect(detail(db, 'u_a', original.id).status).toBe('waiting')
    const replacement = { ...payload, request_id: 'alternate', leave_waitlist_id: original.id }
    expect(() => createUserBooking(db, 'u_a', { ...replacement, time_slot_id: SLOT })).toThrow('time slot is full')
    expect(() => createUserBooking(db, 'u_a', { ...replacement, store_id: 'store-2' })).toThrow(/原候补/)
    expect(() => createUserBooking(db, 'u_a', { ...replacement, leave_waitlist_id: other.id })).toThrow(/原候补/)
    expect(detail(db, 'u_a', original.id).status).toBe('waiting')
    const booked = createUserBooking(db, 'u_a', replacement)
    expect(createUserBooking(db, 'u_a', replacement).id).toBe(booked.id)
    expect(detail(db, 'u_a', original.id).status).toBe('cancelled')
    expect(listBookingWaitlist(db, 'u_b').list[0]).toMatchObject({ id: other.id, status: 'waiting', position: 1 })
    expect(db.prepare('SELECT COUNT(*) FROM bookings WHERE user_id=?').pluck().get('u_a')).toBe(2)
  })

  it('rolls back the alternative if the original queue was promoted during checkout', () => {
    const { db } = createSeededDb(cleanups)
    const pet = addUser(db, 'u_a')
    const fill = fillSlot(db, 'u_c', addUser(db, 'u_c'))
    const original = join(db, 'u_a')
    cancelUserBooking(db, 'u_c', fill)
    expect(() => createUserBooking(db, 'u_a', {
      pet_id: pet, service_id: 's-001', store_id: STORE, time_slot_id: 't-1', booking_date: DATE,
      contact_phone: db.prepare('SELECT phone FROM users WHERE id=?').pluck().get('u_a'),
      leave_waitlist_id: original.id, request_id: 'alternate'
    })).toThrow(/原候补/)
    expect(detail(db, 'u_a', original.id).status).toBe('offered')
    expect(db.prepare('SELECT COUNT(*) FROM bookings WHERE user_id=?').pluck().get('u_a')).toBe(0)
    expect(slotAt(db)).toMatchObject({ held: 1, remaining: 0 })
  })

  it('exposes join, list and leave over authenticated user routes and books through an offer id', async () => {
    const { app, db, authHeader } = createSeededApp(cleanups)
    const petC = addUser(db, 'u_c')
    const fill = fillSlot(db, 'u_c', petC)
    expect((await request(app).get('/api/user/waitlist')).status).toBe(401)

    const joined = await request(app).post('/api/user/waitlist').set(authHeader).send({
      store_id: STORE, booking_date: DATE, time_slot_id: SLOT, service_id: 's-001'
    })
    expect(joined.status).toBe(201)
    expect(joined.body.data.entry).toMatchObject({ status: 'waiting', position: 1 })

    const left = await request(app).post('/api/user/waitlist/' + joined.body.data.entry.id + '/leave').set(authHeader).send({})
    expect(left.status).toBe(200)
    expect(left.body.data.entry.status).toBe('cancelled')
    const again = await request(app).post('/api/user/waitlist').set(authHeader).send({
      store_id: STORE, booking_date: DATE, time_slot_id: SLOT, service_id: 's-001'
    })
    expect(again.status).toBe(201)
    const id = again.body.data.entry.id

    cancelUserBooking(db, 'u_c', fill)
    await request(app).post('/api/user/waitlist/' + id + '/leave').set(authHeader)
      .send({ expected_status: 'waiting' }).expect(409)
    const listed = await request(app).get('/api/user/waitlist').set(authHeader)
    expect(listed.status).toBe(200)
    expect(listed.body.data.list.find(item => item.id === id)).toMatchObject({
      status: 'offered', store_name: 'PetLife 生活馆 · 静安寺店', slot_label: '11:30'
    })
    expect(listed.body.data.list.find(item => item.id === id).expires_in_seconds).toBeGreaterThan(0)
    const picker = await request(app).get('/api/user/waitlist?view=week').set(authHeader).expect(200)
    expect(picker.body.data.list).toHaveLength(1)
    expect(picker.body.data.list[0]).toMatchObject({ id, status: 'offered' })
    expect(picker.body.data.list[0]).not.toHaveProperty('reschedule_options')

    const booked = await request(app).post('/api/user/bookings').set(authHeader).send({
      pet_id: 'pet_001', service_id: 's-001', store_id: STORE, time_slot_id: SLOT,
      booking_date: DATE, contact_phone: '13800000001', waitlist_id: id, request_id: 'wl-http'
    })
    expect(booked.status).toBe(201)
    const after = await request(app).get('/api/user/waitlist').set(authHeader)
    const visits = await request(app).get('/api/user/waitlist?view=week').set(authHeader).expect(200)
    expect(visits.body.data.list).toEqual([])
    expect(visits.body.data.booked_slots).toContainEqual({ booking_date: DATE, store_id: STORE, time_slot_id: SLOT })
    expect(after.body.data.list.find(item => item.id === id)).toMatchObject({
      status: 'booked', booking_id: booked.body.data.booking.id
    })
    expect((await request(app).post('/api/user/waitlist/' + id + '/leave').set(authHeader).send({})).status).toBe(409)
    expect((await request(app).post('/api/user/waitlist').set(authHeader).send({
      store_id: STORE, booking_date: DATE, time_slot_id: SLOT, service_id: 's-001'
    })).status).toBe(409)
  })
})
