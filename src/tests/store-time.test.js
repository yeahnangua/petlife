import { describe, expect, it } from 'vitest'
import { buildStoreDates } from '@/lib/storeTime'
import { bookingCalendar } from '@/lib/bookingCalendar'

describe('Beijing appointment dates', () => {
  it('uses the store day across midnight, month and year boundaries', () => {
    expect(buildStoreDates(2, Date.parse('2026-12-31T15:59:59Z'))).toEqual([
      { date: '2026-12-31', label: '今天', weekday: '周四' },
      { date: '2027-01-01', label: '明天', weekday: '周五' }
    ])
    expect(buildStoreDates(1, Date.parse('2026-12-31T16:00:00Z'))[0].date).toBe('2027-01-01')
  })

  it('exports portable UTC times with no private contact or note, preserving UTF-8 lines', () => {
    const body = bookingCalendar({
      id: 'b1', booking_date: '2027-01-01', start_time: '10:00', duration_minutes: 90,
      contact_phone: 'private', note: 'secret', service_title_snapshot: '洗护'.repeat(30),
      store_name_snapshot: '门店,1;\n楼上'
    })
    expect(body).toContain('DTSTART:20270101T020000Z\r\nDTEND:20270101T033000Z')
    expect(body).toContain('LOCATION:门店\\,1\\;\\n楼上')
    expect(body.replace(/\r\n /g, '')).toContain('洗护'.repeat(30))
    expect(body).not.toMatch(/private|secret/)
    for (const line of body.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  })
})
