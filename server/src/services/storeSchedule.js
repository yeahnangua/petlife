import { loadSlotRange, scheduleRevisions, storeRanges } from '../repositories/bookingRepository.js'
import { demandCapacity, freeSeats, MAX_CAPACITY } from '../../../src/shared/slotCapacity.js'
import { listStores, listActiveStores } from '../repositories/storeRepository.js'
import { listTimeSlots, listEnabledTimeSlots } from '../repositories/timeSlotRepository.js'
import { AppError } from '../utils/appError.js'
import { requireDateString, requireString } from '../utils/validators.js'
import { getStoreDateTime, isStoreSlotStarted } from '../utils/storeTime.js'
import { reconcileQueues, reconcileWaitlist } from './bookingWaitlist.js'

// The calendar, the public listing and both write paths use the same limits.
// Zero pauses new admissions without removing the existing appointments.
export function slotAvailability(db, storeId, date, slots, now = new Date()) {
  return daySlots(date, slots, loadSlotRange(db, storeId, date, date, now), now)
}

function daySlots(date, slots, { usedBySlot, limits, heldBySlot, waitingBySlot }, now) {
  return slots.map(slot => {
    const key = date + '/' + slot.id
    const used = usedBySlot.get(key) ?? 0
    const held = heldBySlot?.get(key) ?? 0
    const waiting = waitingBySlot?.get(key) ?? 0
    const capacity = limits.get(key) ?? slot.capacity
    const remaining = freeSeats(capacity, used, held)
    const started = isStoreSlotStarted(date, slot, now)
    return {
      id: slot.id, label: slot.label, start_time: slot.start_time, capacity, used, held, waiting, remaining, started,
      ...(capacity === 0 ? { paused: true } : {}),
      isAvailable: remaining > 0 && !started
    }
  })
}

function storeWeek(now) {
  const start = Date.parse(getStoreDateTime(now).date + 'T00:00:00Z')
  return Array.from({ length: 7 }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10))
}

// Dashboard demand always follows the live store week, even when browsing a past report.
export function weeklyDemand(db) {
  return db.transaction(() => {
    const now = new Date()
    const dates = storeWeek(now)
    const { scopes } = reconcileQueues(db, now)
    if (!scopes.length) return []
    const names = new Map(listActiveStores(db).map(store => [store.id, store.name]))
    const branches = new Map()
    for (const slot of scopes) {
      const index = dates.indexOf(slot.booking_date)
      const id = slot.store_id
      if (index < 0 || !names.has(id)) continue
      if (!branches.has(id)) {
        branches.set(id, {
          id, name: names.get(id), waiting: 0, held: 0, expandable: 0,
          days: dates.map(date => ({ date, waiting: 0, held: 0 }))
        })
      }
      const branch = branches.get(id)
      branch.waiting += slot.waiting
      branch.held += slot.held
      branch.days[index].waiting += slot.waiting
      branch.days[index].held += slot.held
      // Reconciliation has already closed inactive and started queues.
      const target = demandCapacity({ ...slot, enabled: true }, MAX_CAPACITY)
      branch.expandable += target - slot.capacity
    }
    return [...branches.values()].sort((a, b) => b.expandable - a.expandable || b.waiting - a.waiting || a.id.localeCompare(b.id))
  }).immediate()
}

// Service types currently share each branch's appointment capacity. Return
// only public information and open sessions, with time and date on one clock.
export function openingCalendar(db, now = new Date()) {
  return db.transaction(() => {
    reconcileWaitlist(db, now)
    const dates = storeWeek(now)
    const branches = listActiveStores(db)
    const slots = listEnabledTimeSlots(db).sort((a, b) => a.start_time.localeCompare(b.start_time))
    const range = storeRanges(db, dates[0], dates.at(-1), now)
    const stores = branches.map(({ id, name, address, business_hours }) => ({
      id, name, address, business_hours,
      days: dates.map(date => daySlots(date, slots, range(id), now)
        .filter(slot => slot.isAvailable)
        .map(({ id, label, start_time, remaining }) => ({ id, label, start: start_time, remaining })))
    }))
    return { dates, stores, time: getStoreDateTime(now).time }
  })()
}

// The dates start at the store's midnight. Share both reads and the clock
// across all seven days, even when the selected day is later in the week.
export function weekAvailability(db, storeId, selected, slots, now = new Date()) {
  const dates = storeWeek(now)
  const first = dates[0]
  const range = loadSlotRange(db, storeId, first, dates.at(-1), now)
  let list
  const week = dates.map(date => {
    const daily = daySlots(date, slots, range, now)
    if (date === selected) list = daily
    const open = daily.filter(item => item.isAvailable)
    const earliest = open.reduce((best, slot) => !best || slot.start_time < best.start_time ? slot : best, null)
    return {
      date,
      remaining: open.reduce((sum, slot) => sum + slot.remaining, 0),
      earliest: earliest ? { id: earliest.id, start: earliest.start_time } : null
    }
  })
  return { week, list: list ?? slotAvailability(db, storeId, selected, slots, now) }
}

function staffSlots(date, templates, range, store, now, revisions) {
  const slots = daySlots(date, templates, range, now).map((slot, i) => {
    const enabled = Boolean(templates[i].is_enabled && store.status === 'active')
    return { ...slot, base: templates[i].capacity, end_time: templates[i].end_time, enabled,
      revision: revisions.get(date + '/' + slot.id) ?? 0,
      isAvailable: enabled && slot.isAvailable }
  })
  const available = slots.reduce((total, s) => total + (s.isAvailable ? s.remaining : 0), 0)
  return { date, slots, available }
}

// Keep the weekly grid and the selected day's booking list in one snapshot.
// The number of slot queries is independent of how many cells are displayed.
function readSchedule(db, storeId, date, now) {
  const stores = listStores(db).map(({ id, name, status }) => ({ id, name, status }))
    .sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || a.id.localeCompare(b.id))
  if (!stores.length && !storeId) return { stores, date, slots: [], week: [], appointments: [] }
  storeId ||= stores[0]?.id
  const store = stores.find(item => item.id === storeId)
  if (!store) throw new AppError(404, 40400, '门店不存在，请刷新重试')
  const templates = listTimeSlots(db).sort((a, b) => a.start_time.localeCompare(b.start_time))
  const dates = storeWeek(now)
  const range = loadSlotRange(db, storeId, dates[0], dates.at(-1), now)
  const revisions = scheduleRevisions(db, storeId, dates[0], dates.at(-1), date)
  const week = dates.map(day => staffSlots(day, templates, range, store, now, revisions))
  const selected = week.find(item => item.date === date)
    ?? staffSlots(date, templates, loadSlotRange(db, storeId, date, date, now), store, now, revisions)
  const appointments = db.prepare(`
    SELECT id, booking_no, time_slot_id, pet_name_snapshot AS pet,
      service_title_snapshot AS service, duration_snapshot AS duration, status, status_label,
      COALESCE(NULLIF(start_snapshot, ''), time_slot_label_snapshot) AS start
    FROM bookings WHERE store_id=? AND booking_date=?
    ORDER BY start, id
  `).all(storeId, date)
  return { stores, store_id: storeId, date, slots: selected.slots, week, appointments }
}

export function schedule(db, params) {
  const date = requireDateString(params.date, 'date')
  return db.transaction(() => {
    const now = new Date()
    reconcileWaitlist(db, now)
    return readSchedule(db, params.store_id, date, now)
  })()
}

function validateCapacity(target) {
  if (target !== null && (!Number.isSafeInteger(target) || target < 0 || target > MAX_CAPACITY)) {
    throw new AppError(400, 40000, '名额请输入 0 到 9999 之间的整数')
  }
}

function checkedTarget(slot, previous, date, capacity, maxExtra) {
  const fail = message => {
    throw new AppError(409, 40900, date + ' ' + (slot?.start_time || '') + ' · ' + message)
  }
  if (!slot?.enabled || slot.started) fail('门店或时段已停用，或已过开始时间')
  // Older fixed-limit clients sent only the original five fields.
  const fields = ['capacity', 'base', 'used', 'start_time', 'end_time']
  for (const key of ['held', 'waiting', 'revision']) {
    if (previous?.[key] !== undefined) fields.push(key)
  }
  if (fields.some(key => slot[key] !== previous?.[key])) {
    fail('日程、预约或候补已变化，请重新读取日程后确认')
  }
  const target = maxExtra === undefined ? capacity : demandCapacity(slot, maxExtra)
  if (maxExtra !== undefined && target === slot.capacity) {
    fail('此时段无法按候补加位，请重新读取日程')
  }
  const effective = target ?? slot.base
  if (effective && effective < slot.used + (slot.held ?? 0)) {
    fail('名额不能少于已约人数与候补保留名额，可暂停接单并保留现有预约')
  }
  return target
}

function writeLimits(db, storeId, entries, now) {
  const clear = db.prepare('DELETE FROM store_slot_limits WHERE store_id=? AND booking_date=? AND time_slot_id=?')
  const set = db.prepare(`INSERT INTO store_slot_limits(store_id, booking_date, time_slot_id, capacity)
    VALUES(?, ?, ?, ?) ON CONFLICT(store_id, booking_date, time_slot_id) DO UPDATE SET capacity=excluded.capacity`)
  for (const { date, slot, target } of entries) {
    if (target === null || target === slot.base) clear.run(storeId, date, slot.id)
    else set.run(storeId, date, slot.id, target)
  }
  if (entries.some(({ slot }) => slot.waiting)) reconcileWaitlist(db, now)
}

export function changeLimit(db, payload = {}) {
  const storeId = requireString(payload.store_id, 'store_id')
  const date = requireDateString(payload.date, 'date')
  const slotId = requireString(payload.slot_id, 'slot_id')
  const target = payload.capacity
  validateCapacity(target)
  return db.transaction(() => {
    const now = new Date()
    reconcileWaitlist(db, now)
    const day = readSchedule(db, storeId, date, now)
    const slot = day.slots.find(item => item.id === slotId)
    checkedTarget(slot, payload.previous, date, target)
    writeLimits(db, storeId, [{ date, slot, target }], now)
    return readSchedule(db, storeId, date, now)
  }).immediate()
}

export function changeWeekLimits(db, payload) {
  const storeId = requireString(payload.store_id, 'store_id')
  const selected = requireDateString(payload.date, 'date')
  const { items, capacity, max_extra: maxExtra } = payload
  if (maxExtra === undefined) validateCapacity(capacity)
  else if (capacity !== undefined || !Number.isSafeInteger(maxExtra) || maxExtra < 1 || maxExtra > MAX_CAPACITY) {
    throw new AppError(400, 40000, '按候补加位请单独提交每场增量上限，范围为 1 至 9999')
  }
  if (!Array.isArray(items) || !items.length || items.length > 100) {
    throw new AppError(400, 40000, '每次请选择 1 至 100 个时段')
  }
  const seen = new Set()
  const targets = items.map(item => {
    const date = requireDateString(item?.date, 'date')
    const id = requireString(item?.slot_id, 'slot_id')
    if (maxExtra !== undefined && ['revision', 'waiting', 'held'].some(key => !Number.isSafeInteger(item.previous?.[key]))) {
      throw new AppError(400, 40000, '缺少候补人数、保留名额或日程版本，请重新读取日程')
    }
    const key = date + '/' + id
    if (seen.has(key)) throw new AppError(400, 40000, '同一天的时段不能重复选择')
    seen.add(key)
    return { date, id, previous: item.previous }
  })
  return db.transaction(() => {
    const now = new Date()
    reconcileWaitlist(db, now)
    const { week } = readSchedule(db, storeId, selected, now)
    const entries = targets.map(({ date, id, previous }) => {
      const day = week.find(item => item.date === date)
      if (!day) throw new AppError(409, 40900, '只能批量调整未来七天，请刷新日程')
      const slot = day.slots.find(item => item.id === id)
      const target = checkedTarget(slot, previous, date, capacity, maxExtra)
      return { date, slot, target }
    })
    writeLimits(db, storeId, entries, now)
    return readSchedule(db, storeId, selected, now)
  }).immediate()
}
