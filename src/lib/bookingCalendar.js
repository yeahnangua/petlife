function escapeText(value) {
  return String(value ?? '').replace(/([\\;,])/g, '\\$1').replace(/\r\n?|\n/g, '\\n')
}

// iCalendar limits physical lines to 75 octets, including continuation spaces.
function fold(line) {
  let result = ''
  let size = 0
  const encoder = new TextEncoder()
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (size + bytes > 75) {
      result += '\r\n '
      size = 1
    }
    result += char
    size += bytes
  }
  return result
}

function stamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export function bookingCalendar(booking) {
  const start = new Date(booking.booking_date + 'T' + booking.start_time + ':00+08:00')
  if (!Number.isFinite(start.getTime()) || !(booking.duration_minutes > 0)) return ''
  const end = new Date(start.getTime() + booking.duration_minutes * 60000)
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PetLife//Appointments//ZH',
    'BEGIN:VEVENT', 'UID:' + escapeText(booking.id) + '@petlife',
    'DTSTAMP:' + stamp(new Date()), 'DTSTART:' + stamp(start), 'DTEND:' + stamp(end),
    'SUMMARY:PetLife · ' + escapeText(booking.service_title_snapshot),
    'LOCATION:' + escapeText(booking.store_name_snapshot),
    'END:VEVENT', 'END:VCALENDAR', ''
  ].map(fold).join('\r\n')
}

// A care plan advances only on completion. Export the saved occurrence, never
// an independent repeating series that could drift out of sync.
export function careCalendar(plan, pet) {
  const day = plan.due_on.replaceAll('-', '')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PetLife//Care//ZH',
    'BEGIN:VEVENT', 'UID:' + escapeText(plan.id) + '-' + day + '@petlife',
    'DTSTAMP:' + stamp(new Date()), 'DTSTART;VALUE=DATE:' + day,
    'SUMMARY:' + escapeText(pet + ' · ' + plan.title), 'TRANSP:TRANSPARENT',
    'END:VEVENT', 'END:VCALENDAR', ''
  ].map(fold).join('\r\n')
}
