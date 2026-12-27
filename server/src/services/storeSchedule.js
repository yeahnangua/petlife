import { loadSlotRange, storeRanges } from '../repositories/bookingRepository.js'
import { listStores, listActiveStores } from '../repositories/storeRepository.js'
import { listTimeSlots, listEnabledTimeSlots } from '../repositories/timeSlotRepository.js'
import { AppError } from '../utils/appError.js'
import { requireDateString, requireString } from '../utils/validators.js'
import { getStoreDateTime, isStoreSlotStarted } from '../utils/storeTime.js'

// The calendar, the public listing and both write paths use the same limits.
// Zero pauses new admissions without removing the existing appointments.
export function slotAvailability(db, storeId, date, slots, now = new Date()) {
  return daySlots(date, slots, loadSlotRange(db, storeId, date, date), now)
}

function daySlots(date, slots, { usedBySlot, limits }, now) {
  return slots.map(slot => {
    const key = date + '/' + slot.id
    const used = usedBySlot.get(key) ?? 0
    const capacity = limits.get(key) ?? slot.capacity
    const remaining = Math.max(capacity - used, 0)
    const started = isStoreSlotStarted(date, slot, now)
    return {
      id: slot.id, label: slot.label, start_time: slot.start_time, capacity, used, remaining, started,
      ...(capacity === 0 ? { paused: true } : {}),
      isAvailable: remaining > 0 && !started
    }
  })
}

function storeWeek(now) {
  const start = Date.parse(getStoreDateTime(now).date + 'T00:00:00Z')
  return Array.from({ length: 7 }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10))
}

// Service types currently share each branch's appointment capacity. Return
// only public information and open sessions, with time and date on one clock.
export function openingCalendar(db, now = new Date()) {
  return db.transaction(() => {
    const dates = storeWeek(now)
    const branches = listActiveStores(db)
    const slots = listEnabledTimeSlots(db).sort((a, b) => a.start_time.localeCompare(b.start_time))
    const range = storeRanges(db, dates[0], dates.at(-1))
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
  const range = loadSlotRange(db, storeId, first, dates.at(-1))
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

export function schedule(db, params) {
  const date = requireDateString(params.date, 'date')
  const stores = listStores(db).map(({ id, name, status }) => ({ id, name, status }))
    .sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || a.id.localeCompare(b.id))
  const storeId = params.store_id || stores[0]?.id
  const store = stores.find(item => item.id === storeId)
  if (!stores.length && !storeId) return { stores, date, slots: [], appointments: [] }
  if (!store) throw new AppError(404, 40400, '门店不存在，请刷新重试')
  const all = listTimeSlots(db)
  const slots = slotAvailability(db, storeId, date, all).map((slot, i) => ({
    ...slot, base: all[i].capacity, end_time: all[i].end_time,
    enabled: Boolean(all[i].is_enabled && store.status === 'active')
  })).sort((a, b) => a.start_time.localeCompare(b.start_time))
  const appointments = db.prepare(`
    SELECT id, booking_no, time_slot_id, pet_name_snapshot AS pet,
      service_title_snapshot AS service, duration_snapshot AS duration, status, status_label,
      COALESCE(NULLIF(start_snapshot, ''), time_slot_label_snapshot) AS start
    FROM bookings WHERE store_id=? AND booking_date=?
    ORDER BY start, id
  `).all(storeId, date)
  return { stores, store_id: storeId, date, slots, appointments }
}

export function changeLimit(db, payload = {}) {
  const storeId = requireString(payload.store_id, 'store_id')
  const date = requireDateString(payload.date, 'date')
  const slotId = requireString(payload.slot_id, 'slot_id')
  const target = payload.capacity
  if (target !== null && (!Number.isSafeInteger(target) || target < 0 || target > 9999)) {
    throw new AppError(400, 40000, '名额请输入 0 到 9999 之间的整数')
  }
  return db.transaction(() => {
    const day = schedule(db, { date, store_id: storeId })
    const slot = day.slots.find(item => item.id === slotId)
    if (!slot?.enabled || slot.started) throw new AppError(409, 40900, '门店或时段已停用，或已过开始时间')
    if (['capacity', 'base', 'used', 'start_time', 'end_time'].some(key => slot[key] !== payload.previous?.[key])) {
      throw new AppError(409, 40900, '日程或已约人数已变化，请刷新后重新确认')
    }
    if (target && target < slot.used) throw new AppError(409, 40900, '名额不能少于已约人数，可暂停接单并保留现有预约')
    if (target === null || target === slot.base) {
      db.prepare('DELETE FROM store_slot_limits WHERE store_id=? AND booking_date=? AND time_slot_id=?').run(storeId, date, slotId)
    } else {
      db.prepare(`INSERT INTO store_slot_limits(store_id, booking_date, time_slot_id, capacity)
        VALUES(?, ?, ?, ?) ON CONFLICT(store_id, booking_date, time_slot_id) DO UPDATE SET capacity=excluded.capacity`)
        .run(storeId, date, slotId, target)
    }
    return schedule(db, { date, store_id: storeId })
  }).immediate()
}
