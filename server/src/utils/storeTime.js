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

export function isStoreSlotStarted(bookingDate, timeSlot, date = new Date()) {
  const current = getStoreDateTime(date)

  // The date picker only offers today and future dates. Keeping historical
  // fixture dates capacity-only also lets administrators inspect old records.
  if (bookingDate !== current.date) {
    return false
  }

  const startTime = String(timeSlot?.start_time || '').trim()
  return /^\d{2}:\d{2}$/.test(startTime) && startTime <= current.time.slice(0, 5)
}
