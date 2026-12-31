const STORE_TIME_ZONE = 'Asia/Shanghai'

const STORE_CLOCK_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: STORE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23'
})

function formatParts(date) {
  return Object.fromEntries(
    STORE_CLOCK_FORMATTER.formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value])
  )
}

export function getStoreDateTime(date = new Date()) {
  const parts = formatParts(date)

  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}:${parts.second}`
  }
}

export function storeWeek(now) {
  const start = Date.parse(getStoreDateTime(now).date + 'T00:00:00Z')
  return Array.from({ length: 7 }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10))
}

export function toStoreUtcStamp(date = new Date()) {
  return date.toISOString().slice(0, 19).replace('T', ' ')
}

export function isStoreSlotStarted(bookingDate, timeSlot, date = new Date()) {
  const current = getStoreDateTime(date)

  if (bookingDate !== current.date) return bookingDate < current.date

  const startTime = String(timeSlot?.start_time || '').trim()
  return /^\d{2}:\d{2}$/.test(startTime) && startTime <= current.time.slice(0, 5)
}

export function bookingStart(row) {
  // Only use the historic label for pre-snapshot bookings.
  return row.start_snapshot || row.time_slot_label_snapshot?.match(/^([01]\d|2[0-3]):[0-5]\d/)?.[0] || ''
}

export function canReschedule(row, now = new Date()) {
  const start = bookingStart(row)
  return row.status === 'pendingService' && Boolean(start) &&
    !isStoreSlotStarted(row.booking_date, { start_time: start }, now)
}

export function scheduledAt(row) {
  const start = bookingStart(row)
  const label = row.time_slot_label_snapshot
  const text = !start || label === start || label?.startsWith(start + '-') ? label
    : /\d\d:\d\d/.test(label) ? start : [start, label].filter(Boolean).join(' · ')
  return [row.booking_date, text].filter(Boolean).join(' ')
}
