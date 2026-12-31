import { createHash } from 'node:crypto'
import { loadSlotRange } from '../repositories/bookingRepository.js'
import { freeSeats } from '../../../src/shared/slotCapacity.js'
import { findActiveServiceById } from '../repositories/serviceRepository.js'
import { findActiveStoreById } from '../repositories/storeRepository.js'
import { findEnabledTimeSlotById, findTimeSlotById } from '../repositories/timeSlotRepository.js'
import { AppError } from '../utils/appError.js'
import { checkConfirmation } from '../utils/confirmation.js'
import { bookingStart, canReschedule, getStoreDateTime, isStoreSlotStarted, scheduledAt, storeWeek, toStoreUtcStamp } from '../utils/storeTime.js'
import { requireDateString, requireString } from '../utils/validators.js'

export const WAITLIST_OFFER_MINUTES = 30
const HISTORY_LIMIT = 60

const STATUS_LABELS = {
  waiting: '候补中',
  offered: '名额已保留',
  booked: '已预约',
  cancelled: '已取消',
  expired: '已过期'
}

const ENTRY_SELECT = `
  SELECT w.*,
    CASE WHEN w.status='waiting' THEN (
      SELECT COUNT(*) + 1 FROM booking_waitlist q
      WHERE q.store_id=w.store_id AND q.booking_date=w.booking_date AND q.time_slot_id=w.time_slot_id
        AND q.status='waiting' AND (q.created_at, q.id) < (w.created_at, w.id)
    ) END AS position,
    l.capacity = 0 AS paused,
    COALESCE(s.name, w.store_name_snapshot) AS store_name,
    COALESCE(t.label, w.slot_label_snapshot) AS slot_label,
    COALESCE(t.start_time, w.start_snapshot) AS start_time,
    COALESCE(sv.title, w.service_title_snapshot) AS service_title
  FROM booking_waitlist w
  LEFT JOIN stores s ON s.id = w.store_id
  LEFT JOIN time_slots t ON t.id = w.time_slot_id
  LEFT JOIN services sv ON sv.id = w.service_id
  LEFT JOIN store_slot_limits l ON l.store_id=w.store_id AND l.booking_date=w.booking_date
    AND l.time_slot_id=w.time_slot_id
`

function clock(now) {
  return now instanceof Date ? now : new Date(now ?? Date.now())
}

function entryId(value) {
  const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
    throw new AppError(400, 40000, '候补编号无效')
  }
  return id
}

function mapEntry(row, now) {
  const expiresAt = row.expires_at ? Date.parse(row.expires_at.replace(' ', 'T') + 'Z') : null
  // Live entries follow the current schedule. History describes the original request.
  const active = row.status === 'waiting' || row.status === 'offered'
  const original = active ? null : row
  return {
    id: row.id,
    status: row.status,
    status_label: row.close_reason ? '已结束' : STATUS_LABELS[row.status] ?? row.status,
    ...(row.close_reason ? { close_reason: row.close_reason } : {}),
    ...(row.paused && active ? { paused: true } : {}),
    store_id: row.store_id,
    store_name: original?.store_name_snapshot || row.store_name,
    booking_date: row.booking_date,
    time_slot_id: row.time_slot_id,
    slot_label: original?.slot_label_snapshot || row.slot_label,
    start_time: original?.start_snapshot ?? row.start_time ?? '',
    ...(active && row.start_snapshot && row.start_snapshot !== row.start_time
      ? { original_start_time: row.start_snapshot } : {}),
    service_id: row.service_id || '',
    service_title: original?.service_title_snapshot || row.service_title || '',
    created_at: row.created_at,
    ...(row.closed_at ? { closed_at: row.closed_at } : {}),
    offered_at: row.offered_at || '',
    expires_at: row.expires_at || '',
    expires_in_seconds: row.status === 'offered' && expiresAt !== null
      ? Math.max(0, Math.floor((expiresAt - now.getTime()) / 1000))
      : 0,
    booking_id: row.booking_id || '',
    ...(row.position === null ? {} : { position: row.position })
  }
}

function readEntry(db, id, now) {
  return mapEntry(db.prepare(`${ENTRY_SELECT} WHERE w.id = ?`).get(id), now)
}

function expireOffers(db, stamp, scope = null) {
  if (scope) {
    return db.prepare(`UPDATE booking_waitlist SET status='expired', closed_at=?
      WHERE store_id=? AND booking_date=? AND time_slot_id=? AND status='offered' AND (expires_at IS NULL OR expires_at <= ?)`)
      .run(stamp, scope.storeId, scope.bookingDate, scope.timeSlotId, stamp).changes
  }
  return db.prepare(`UPDATE booking_waitlist SET status='expired', closed_at=?
    WHERE status='offered' AND (expires_at IS NULL OR expires_at <= ?)`).run(stamp, stamp).changes
}

export function reconcileWaitlist(db, now = new Date()) {
  return reconcileQueues(db, now).offered
}

const closures = {
  store: { column: 'store_id', reason: '门店已暂停营业' },
  service: { column: 'service_id', reason: '服务已下架' },
  slot: { column: 'time_slot_id', reason: '时段已停用' }
}

// The admin console opts in with "check". Customer and entry identifiers stay
// inside the transaction, even when a replacement queue has the same size.
export function verifyWaitlistReview(expected, impact) {
  if (expected === undefined || (!impact.entries.length && expected === 'check')) return
  const { entries, ...summary } = impact
  const review = createHash('sha256').update(JSON.stringify(impact)).digest('hex')
  if (expected === review) return
  const message = expected === 'check' ? '请核对候补变更' : '候补已变化，请重新核对'
  throw new AppError(409, 40913, message, { ...summary, review })
}

function sessionKey(row) {
  return JSON.stringify([row.store_id, row.booking_date, row.time_slot_id])
}

function emptyImpact() {
  return { waiting: 0, held: 0, ending: 0, shortened: 0, promoted: 0 }
}

function reviewSession(row, storeName, start) {
  return {
    store_id: row.store_id, store_name: storeName, booking_date: row.booking_date,
    time_slot_id: row.time_slot_id, start_time: start, ...emptyImpact()
  }
}

function summarizeSessions(sessions) {
  const ordered = [...sessions.values()].sort((a, b) =>
    a.booking_date.localeCompare(b.booking_date) || a.start_time.localeCompare(b.start_time) ||
    a.store_id.localeCompare(b.store_id) || a.time_slot_id.localeCompare(b.time_slot_id))
  const totals = emptyImpact()
  for (const field of Object.keys(totals)) {
    for (const session of ordered) totals[field] += session[field]
  }
  return { ...totals, sessions: ordered }
}

function slotChanges(previous, next) {
  const changes = []
  if (previous.start_time !== next.start_time) changes.push(previous.start_time + ' → ' + next.start_time)
  if (previous.capacity !== next.capacity) changes.push('默认容量 ' + previous.capacity + ' → ' + next.capacity)
  return changes.join(' · ')
}

// Run inside the catalog writer's transaction, before offering any released seats.
// A later opening must not revive a queue that ended between scheduler ticks.
export function reconcileCatalogWaitlist(db, kind, previous, nextSlot = null, at = new Date()) {
  const { column, reason } = closures[kind]
  const stamp = toStoreUtcStamp(at)
  const { date, time } = getStoreDateTime(at)
  const started = (day, start) => day < date || (day === date && start <= time.slice(0, 5))
  const capacityOnly = nextSlot?.is_enabled && previous.is_enabled && previous.start_time === nextSlot.start_time
  const entries = capacityOnly ? [] : db.prepare(`SELECT q.id, q.user_id, q.store_id, q.booking_date, q.time_slot_id,
      q.status, q.expires_at, COALESCE(s.name, q.store_name_snapshot) AS store_name, t.start_time
    FROM booking_waitlist q JOIN time_slots t ON t.id=q.time_slot_id
    LEFT JOIN stores s ON s.id=q.store_id
    WHERE q.${column}=? AND q.status IN ('waiting','offered') ORDER BY q.id`).all(previous.id)
  const close = db.prepare(`UPDATE booking_waitlist SET status='expired', closed_at=?, close_reason=? WHERE id=?`)
  const notify = db.prepare('INSERT INTO inbox(user_id, event, source, summary, created_at) VALUES(?, ?, ?, ?, ?)')
  const customers = new Set()
  const sessions = new Map()
  const snapshot = []
  for (const entry of entries) {
    const before = kind === 'slot' ? previous.start_time : entry.start_time
    if (started(entry.booking_date, before) || (kind === 'slot' && !previous.is_enabled) ||
        (entry.status === 'offered' && (!entry.expires_at || entry.expires_at <= stamp))) {
      close.run(stamp, '', entry.id)
      continue
    }
    const where = entry.store_name + ' · ' + entry.booking_date + ' ' + before
    const key = sessionKey(entry)
    if (!sessions.has(key)) sessions.set(key, reviewSession(entry, entry.store_name, before))
    const session = sessions.get(key)
    customers.add(entry.user_id)
    snapshot.push([entry.id, entry.status, entry.expires_at])
    if (entry.status === 'offered') session.held++
    else session.waiting++
    if (nextSlot?.is_enabled && !started(entry.booking_date, nextSlot.start_time)) {
      if (entry.status === 'offered') {
        const opening = new Date(entry.booking_date + 'T' + nextSlot.start_time + ':00+08:00')
        if (entry.expires_at > toStoreUtcStamp(opening)) session.shortened++
      }
      notify.run(entry.user_id, 'waitlist.time', String(entry.id), where + ' 调整至 ' + nextSlot.start_time, stamp)
      continue
    }
    session.ending++
    const explanation = nextSlot?.is_enabled ? '开场时间已提前，场次已开始' : reason
    close.run(stamp, explanation, entry.id)
    notify.run(entry.user_id, 'waitlist.closed', String(entry.id), where + ' · ' + explanation, stamp)
  }
  // Reconciliation also processes unrelated expirations. Only review new offers
  // in the changed sessions, including other services inheriting released seats.
  const revision = db.prepare(`SELECT revision FROM store_slot_revisions
    WHERE store_id=? AND booking_date=? AND time_slot_id=?`).pluck()
  reconcileQueues(db, at, (scope, offers) => {
    const key = sessionKey(scope)
    if (capacityOnly && scope.time_slot_id === previous.id && !scope.overridden) {
      const session = reviewSession(scope, offers[0].store_name, scope.start_time)
      session.waiting = scope.waiting
      session.held = scope.held
      sessions.set(key, session)
    }
    const session = sessions.get(key)
    if (!session || (kind === 'service' && !session.held)) return
    session.promoted = offers.length
    session.after = {
      waiting: scope.waiting - offers.length,
      remaining: freeSeats(scope.capacity, scope.used, scope.held + offers.length)
    }
    // The revision catches changes behind the recipients as well. A new
    // hold's deadline runs from the eventual save, so leave it out of the review.
    const version = revision.get(scope.store_id, scope.booking_date, scope.time_slot_id)
    snapshot.push(['promoted', version, offers.map(offer => offer.id)])
    for (const offer of offers) customers.add(offer.user_id)
  })
  return {
    ...summarizeSessions(sessions), kind, entries: snapshot, customers: customers.size,
    item: previous.name || previous.title || previous.label,
    change: nextSlot?.is_enabled ? slotChanges(previous, nextSlot) : reason
  }
}

// Read occupancy once across all live queues. Only slots that can offer a seat
// need to read individual entries, even when many branches are fully booked.
export function reconcileQueues(db, now = new Date(), onOffers) {
  const run = () => {
    const at = clock(now)
    const stamp = toStoreUtcStamp(at)
    const { date, time } = getStoreDateTime(at)
    db.prepare(`UPDATE booking_waitlist AS queue SET status='expired', closed_at=?
      WHERE status IN ('waiting','offered') AND (
        booking_date < ? OR NOT EXISTS (
          SELECT 1 FROM time_slots slot WHERE slot.id = queue.time_slot_id AND slot.is_enabled=1
            AND (queue.booking_date > ? OR slot.start_time > ?)
        ) OR NOT EXISTS (SELECT 1 FROM stores WHERE id=queue.store_id AND status='active')
        OR (service_id<>'' AND NOT EXISTS (SELECT 1 FROM services WHERE id=queue.service_id AND status='active'))
      )`).run(stamp, date, date, time.slice(0, 5))
    // A time edit can move opening ahead of a deadline already issued to a customer.
    // A later edit must never restore time that has already been lost.
    db.prepare(`UPDATE booking_waitlist AS q
      SET expires_at=datetime(q.booking_date || 'T' || slot.start_time || ':00+08:00')
      FROM time_slots AS slot WHERE q.status='offered' AND q.time_slot_id=slot.id
        AND q.expires_at > datetime(q.booking_date || 'T' || slot.start_time || ':00+08:00')`).run()
    expireOffers(db, stamp)
    const scopes = db.prepare(`
      SELECT q.store_id, q.booking_date, q.time_slot_id, t.start_time,
        COALESCE(l.capacity, t.capacity) AS capacity, l.capacity IS NOT NULL AS overridden,
        SUM(q.status='waiting') AS waiting, SUM(q.status='offered') AS held,
        (SELECT COUNT(*) FROM bookings b WHERE b.store_id=q.store_id AND b.booking_date=q.booking_date
          AND b.time_slot_id=q.time_slot_id AND b.status!='cancelled') AS used
      FROM booking_waitlist q
      JOIN time_slots t ON t.id=q.time_slot_id
      LEFT JOIN store_slot_limits l ON l.store_id=q.store_id AND l.booking_date=q.booking_date
        AND l.time_slot_id=q.time_slot_id
      WHERE q.status IN ('waiting','offered')
      GROUP BY q.store_id, q.booking_date, q.time_slot_id
      ORDER BY q.store_id, q.booking_date, q.time_slot_id
    `).all()
    let offered = 0
    for (const scope of scopes) {
      const open = freeSeats(scope.capacity, scope.used, scope.held)
      if (!open || !scope.waiting) continue
      const offers = offerSeats(db, scope.store_id, scope.booking_date, scope.time_slot_id, open, at)
      if (offers.length) onOffers?.(scope, offers)
      scope.waiting -= offers.length
      scope.held += offers.length
      offered += offers.length
    }
    return { scopes, offered }
  }
  return db.inTransaction ? run() : db.transaction(run).immediate()
}

export function promoteWaitlist(db, storeId, bookingDate, timeSlotId, now = new Date()) {
  const at = clock(now)
  const stamp = toStoreUtcStamp(at)
  expireOffers(db, stamp, { storeId, bookingDate, timeSlotId })

  const store = findActiveStoreById(db, storeId)
  const slot = findTimeSlotById(db, timeSlotId)
  if (!store || !slot || !slot.is_enabled || isStoreSlotStarted(bookingDate, slot, at)) return 0

  const range = loadSlotRange(db, storeId, bookingDate, bookingDate, at)
  const key = bookingDate + '/' + timeSlotId
  const capacity = range.limits.get(key) ?? slot.capacity
  if (!capacity) return 0
  const open = freeSeats(capacity, range.usedBySlot.get(key), range.heldBySlot.get(key))
  if (open <= 0) return 0
  return offerSeats(db, storeId, bookingDate, timeSlotId, open, at).length
}

function offerDeadline(entry) {
  const expiry = getStoreDateTime(new Date(entry.expires_at.replace(' ', 'T') + 'Z'))
  return expiry.date.slice(5).replace('-', '/') + ' ' + expiry.time.slice(0, 5)
}

function noticeSummary(entry) {
  const time = scheduledAt({
    booking_date: entry.booking_date, start_snapshot: entry.start_time, time_slot_label_snapshot: entry.slot_label
  })
  const where = entry.store_name + ' · ' + time
  if (entry.status !== 'offered') return ['原候补 ' + where, entry.close_reason].filter(Boolean).join(' · ')
  return where + ' 候补名额已保留，请在 ' + offerDeadline(entry) + ' 前完成预约'
}

// Resolve just this page of notifications. Keep the original delivery text in the inbox table.
export function presentWaitlistNotices(db, userId, messages) {
  const notices = messages.filter(item => item.event.startsWith('waitlist.'))
  if (!notices.length) return
  const ids = notices.map(item => item.source)
  const rows = db.prepare(`${ENTRY_SELECT} WHERE w.user_id=? AND w.id IN (${ids.map(() => '?').join(',')})`)
    .all(userId, ...ids)
  const entries = new Map(rows.map(row => [String(row.id), row]))
  const now = new Date()
  for (const notice of notices) {
    const row = entries.get(notice.source)
    notice.waitlist_status = row?.status ?? null
    if (!row) {
      notice.summary = '请打开我的候补查看最新记录'
      continue
    }
    const entry = mapEntry(row, now)
    if (entry.close_reason) notice.close_reason = entry.close_reason
    if (notice.event === 'waitlist.offered') notice.summary = noticeSummary(entry)
    if (notice.event === 'waitlist.time') {
      // Keep the actual change as history, with the current outcome on each read.
      const active = entry.status === 'offered' || entry.status === 'waiting'
      if (!active) notice.summary += ' · ' + entry.status_label
      else if (!notice.summary.endsWith(entry.start_time)) notice.summary += ' · 当前开场 ' + entry.start_time
      if (entry.status === 'offered') notice.summary += '，请在 ' + offerDeadline(entry) + ' 前完成预约'
    }
  }
}

function offerSeats(db, storeId, bookingDate, timeSlotId, open, at) {
  const stamp = toStoreUtcStamp(at)
  const waiting = db.prepare(`SELECT q.id, q.user_id, q.booking_date, s.name AS store_name,
      t.start_time, t.label AS slot_label
    FROM booking_waitlist q
    JOIN stores s ON s.id=q.store_id
    JOIN time_slots t ON t.id=q.time_slot_id
    WHERE q.store_id=? AND q.booking_date=? AND q.time_slot_id=? AND q.status='waiting'
    ORDER BY q.created_at, q.id LIMIT ?`).all(storeId, bookingDate, timeSlotId, open)
  if (!waiting.length) return []

  const opening = waiting[0]
  const startsAt = Date.parse(bookingDate + 'T' + opening.start_time + '+08:00')
  const expires = new Date(Math.min(startsAt, at.getTime() + WAITLIST_OFFER_MINUTES * 60000))
  const expiresStamp = toStoreUtcStamp(expires)
  const offer = db.prepare(`UPDATE booking_waitlist
    SET status='offered', offered_at=?, expires_at=? WHERE id=? AND status='waiting'`)
  const notify = db.prepare(`INSERT INTO inbox(user_id, event, source, summary, created_at)
    VALUES(?, 'waitlist.offered', ?, ?, ?)`)
  const summary = noticeSummary({ ...opening, status: 'offered', expires_at: expiresStamp })
  for (const row of waiting) {
    offer.run(stamp, expiresStamp, row.id)
    notify.run(row.user_id, String(row.id), summary, stamp)
  }
  return waiting
}

// Fetch the owner's eligible visits once, only when there is a hold to use.
function addRescheduleOptions(db, userId, list, at) {
  const offers = list.filter(entry => entry.status === 'offered')
  if (!offers.length) return
  const visits = db.prepare(`SELECT b.id, b.booking_no, b.store_id, b.service_id, b.booking_date, b.time_slot_id,
      b.start_snapshot, b.time_slot_label_snapshot, b.pet_name_snapshot, b.service_title_snapshot, b.status
    FROM bookings b JOIN services s ON s.id=b.service_id AND s.status='active'
    WHERE b.user_id=? AND b.status='pendingService' AND b.booking_date>=?
    ORDER BY b.booking_date, b.start_snapshot, b.id`).all(userId, getStoreDateTime(at).date)
    .filter(visit => canReschedule(visit, at))
  for (const offer of offers) {
    offer.reschedule_options = visits.filter(visit => visit.store_id === offer.store_id &&
      (!offer.service_id || visit.service_id === offer.service_id) &&
      (visit.booking_date !== offer.booking_date || visit.time_slot_id !== offer.time_slot_id))
      .map(visit => ({
        id: visit.id, booking_no: visit.booking_no, pet_name: visit.pet_name_snapshot,
        service_title: visit.service_title_snapshot, scheduled_at: scheduledAt(visit),
        booking_date: visit.booking_date, time_slot_id: visit.time_slot_id, start_time: bookingStart(visit)
      }))
  }
}

export function listBookingWaitlist(db, userId, now = new Date(), { weekOnly = false, fromWaitlist } = {}) {
  const at = clock(now)
  const sourceId = fromWaitlist == null ? null : entryId(fromWaitlist)
  return db.transaction(() => {
    reconcileWaitlist(db, at)
    const week = storeWeek(at)
    const first = week[0]
    const last = week.at(-1)
    const active = db.prepare(`${ENTRY_SELECT}
      WHERE w.user_id=? AND w.status IN ('waiting','offered')
        AND (?=0 OR w.booking_date BETWEEN ? AND ? OR w.id=?)
      ORDER BY w.status='offered' DESC, w.expires_at, w.id DESC`)
      .all(userId, Number(weekOnly), first, last, sourceId)
    const list = active.map(row => mapEntry(row, at))
    if (!weekOnly) {
      addRescheduleOptions(db, userId, list, at)
      // A history limit must never hide a live hold or a place in the queue.
      const history = db.prepare(`${ENTRY_SELECT} WHERE w.user_id=? AND w.status NOT IN ('waiting','offered')
        ORDER BY COALESCE(NULLIF(w.closed_at, ''), w.created_at) DESC, w.id DESC LIMIT ?`).all(userId, HISTORY_LIMIT)
      for (const row of history) list.push(mapEntry(row, at))
      // Old inbox links can point beyond the recent history window.
      if (sourceId && history.length === HISTORY_LIMIT && !list.some(entry => entry.id === sourceId)) {
        const linked = db.prepare(`${ENTRY_SELECT} WHERE w.user_id=? AND w.id=?`).get(userId, sourceId)
        if (linked) list.push(mapEntry(linked, at))
      }
    }
    const bookedSlots = db.prepare(`SELECT DISTINCT store_id, booking_date, time_slot_id FROM bookings
      WHERE user_id=? AND status!='cancelled' AND booking_date BETWEEN ? AND ?
      ORDER BY booking_date, store_id, time_slot_id`).all(userId, first, last)
    return { list, booked_slots: bookedSlots, offer_minutes: WAITLIST_OFFER_MINUTES, server_time: at.getTime() }
  }).immediate()
}

export function joinBookingWaitlist(db, userId, payload = {}, now = new Date()) {
  const at = clock(now)
  const stamp = toStoreUtcStamp(at)
  const storeId = requireString(payload.store_id, 'store_id')
  const timeSlotId = requireString(payload.time_slot_id, 'time_slot_id')
  const bookingDate = requireDateString(payload.booking_date, 'booking_date')
  const serviceId = payload.service_id == null || payload.service_id === ''
    ? '' : requireString(payload.service_id, 'service_id')

  return db.transaction(() => {
    const store = findActiveStoreById(db, storeId)
    if (!store) throw new AppError(404, 40400, '门店不存在或已暂停营业')
    const slot = findEnabledTimeSlotById(db, timeSlotId)
    if (!slot) throw new AppError(404, 40400, '时段不存在或已停用')
    checkConfirmation(payload.confirmation, { slot: slot.label, start: slot.start_time }, '时段已变化，请重新选择候补时间')
    if (isStoreSlotStarted(bookingDate, slot, at)) throw new AppError(409, 40900, '该时段已开始，无法候补')
    const service = serviceId ? findActiveServiceById(db, serviceId) : null
    if (serviceId && !service) throw new AppError(404, 40400, '服务已下架，请重新选择')

    promoteWaitlist(db, storeId, bookingDate, timeSlotId, at)
    const existing = db.prepare(`SELECT id FROM booking_waitlist
      WHERE user_id=? AND store_id=? AND booking_date=? AND time_slot_id=? AND status IN ('waiting','offered')
      ORDER BY id DESC LIMIT 1`).get(userId, storeId, bookingDate, timeSlotId)
    if (existing) return readEntry(db, existing.id, at)

    const range = loadSlotRange(db, storeId, bookingDate, bookingDate, at)
    const key = bookingDate + '/' + timeSlotId
    const capacity = range.limits.get(key) ?? slot.capacity
    const remaining = freeSeats(capacity, range.usedBySlot.get(key), range.heldBySlot.get(key))
    if (!capacity) throw new AppError(409, 40900, '该时段已暂停预约，暂不接受候补')
    if (remaining > 0) throw new AppError(409, 40900, '该时段仍有空位，请直接预约')
    const booked = db.prepare(`SELECT 1 FROM bookings
      WHERE user_id=? AND store_id=? AND booking_date=? AND time_slot_id=? AND status != 'cancelled'`)
      .get(userId, storeId, bookingDate, timeSlotId)
    if (booked) throw new AppError(409, 40900, '你已预约该时段')

    const result = db.prepare(`INSERT INTO booking_waitlist (
        user_id, store_id, store_name_snapshot, booking_date, time_slot_id,
        slot_label_snapshot, start_snapshot, service_id, service_title_snapshot,
        status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?)`).run(
      userId, storeId, store.name, bookingDate, timeSlotId,
      slot.label, slot.start_time, serviceId, service?.title ?? '', stamp
    )
    return readEntry(db, Number(result.lastInsertRowid), at)
  }).immediate()
}

export function leaveBookingWaitlist(db, userId, id, now = new Date(), expectedStatus) {
  const at = clock(now)
  const stamp = toStoreUtcStamp(at)
  const target = entryId(id)
  return db.transaction(() => {
    reconcileWaitlist(db, at)
    const row = db.prepare('SELECT * FROM booking_waitlist WHERE id=? AND user_id=?').get(target, userId)
    if (!row) throw new AppError(404, 40400, '找不到这条候补记录')
    if (!['waiting', 'offered'].includes(row.status)) {
      throw new AppError(409, 40900, '候补已结束，无需取消')
    }
    if (expectedStatus !== undefined && expectedStatus !== row.status) {
      throw new AppError(409, 40900, '候补状态已变化，请核对后再决定是否退出')
    }
    db.prepare("UPDATE booking_waitlist SET status='cancelled', closed_at=? WHERE id=?").run(stamp, target)
    if (row.status === 'offered') promoteWaitlist(db, row.store_id, row.booking_date, row.time_slot_id, at)
    return readEntry(db, target, at)
  }).immediate()
}

// Run in the new booking's transaction. A waiting entry holds no seats. If it
// gained a hold during checkout, the customer must review that decision again.
export function withdrawReplacedWaitlist(db, id, booking, now) {
  const result = db.prepare(`UPDATE booking_waitlist SET status='cancelled', closed_at=?
    WHERE id=? AND user_id=? AND store_id=? AND service_id=? AND status='waiting'
      AND (booking_date<>? OR time_slot_id<>?)`).run(
    toStoreUtcStamp(now), entryId(id), booking.user_id, booking.store_id, booking.service_id,
    booking.booking_date, booking.time_slot_id
  )
  if (!result.changes) {
    throw new AppError(409, 40900, '原候补状态或时段已变化，预约未提交，请刷新后重新确认')
  }
}

export function claimWaitlistOffer(db, userId, waitlistId, { storeId, bookingDate, timeSlotId }, now = new Date()) {
  const at = clock(now)
  const stamp = toStoreUtcStamp(at)
  let row
  if (waitlistId !== null && waitlistId !== undefined && waitlistId !== '') {
    const id = entryId(waitlistId)
    row = db.prepare('SELECT * FROM booking_waitlist WHERE id=? AND user_id=?').get(id, userId)
    if (!row) throw new AppError(404, 40400, '候补记录不存在')
    if (row.store_id !== storeId || row.booking_date !== bookingDate || row.time_slot_id !== timeSlotId) {
      throw new AppError(409, 40900, '候补时段与预约时段不一致，请刷新后重试')
    }
    if (row.status === 'waiting') throw new AppError(409, 40900, '候补仍在排队，请等待名额')
    if (row.status !== 'offered') return null
    if (!row.expires_at || row.expires_at <= stamp) {
      db.prepare("UPDATE booking_waitlist SET status='expired', closed_at=? WHERE id=? AND status='offered'").run(stamp, row.id)
      return null
    }
  } else {
    row = db.prepare(`SELECT * FROM booking_waitlist
      WHERE user_id=? AND store_id=? AND booking_date=? AND time_slot_id=?
        AND status='offered' AND expires_at > ?
      ORDER BY expires_at DESC, id DESC LIMIT 1`).get(userId, storeId, bookingDate, timeSlotId, stamp)
    if (!row) return null
  }
  db.prepare("UPDATE booking_waitlist SET status='booked', closed_at=? WHERE id=? AND status='offered'").run(stamp, row.id)
  return row.id
}

export function fulfillWaitlistOnBooking(db, userId, { storeId, bookingDate, timeSlotId, bookingId, waitlistId }, now = new Date()) {
  const stamp = toStoreUtcStamp(clock(now))
  if (waitlistId) db.prepare('UPDATE booking_waitlist SET booking_id=? WHERE id=?').run(bookingId, waitlistId)
  db.prepare(`UPDATE booking_waitlist SET status='booked', booking_id=?, closed_at=?
    WHERE user_id=? AND store_id=? AND booking_date=? AND time_slot_id=? AND status='waiting'`)
    .run(bookingId, stamp, userId, storeId, bookingDate, timeSlotId)
}
