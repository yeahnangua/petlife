// Store times are UTC+8. Use UTC accessors on the shifted clock so that a
// customer's device time zone and daylight saving changes cannot move a day.
const offset = 8 * 3600000

export function formatStoreTime(utc) {
  if (!utc) return ''
  const instant = Date.parse(utc.replace(' ', 'T') + 'Z')
  if (!Number.isFinite(instant)) return ''
  return new Date(instant + offset).toISOString().slice(0, 19).replace('T', ' ')
}

const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'UTC' })

export function buildStoreDates(count = 7, now = Date.now()) {
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(now + offset + index * 86400000)
    return {
      date: day.toISOString().slice(0, 10),
      label: ['今天', '明天'][index] ?? `${day.getUTCMonth() + 1}/${day.getUTCDate()}`,
      weekday: weekday.format(day)
    }
  })
}

// Use the shop's calendar even if the device clock is off or midnight passed.
export function withStoreWeek(week) {
  const dates = buildStoreDates(week.length, Date.parse(week[0].date + 'T00:00:00+08:00'))
  return week.map((day, index) => ({ ...dates[index], ...day }))
}

// Operators can give a slot a name. Always show its actual start as well.
export function slotText(slot) {
  const start = slot.start || slot.start_time
  if (!start || slot.label === start || slot.label?.startsWith(start + '-')) return slot.label
  return /\d\d:\d\d/.test(slot.label) ? start : [start, slot.label].filter(Boolean).join(' · ')
}
