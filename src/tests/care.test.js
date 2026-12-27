import { describe, expect, it } from 'vitest'
import { birthdays, calendarGrid, dayOffset, monthOffset, validDay, weekIndex } from '../lib/care'
import { careCalendar } from '../lib/bookingCalendar'

describe('calendar civil dates', () => {
  it('uses Monday starts and handles years and six-week months without device offsets', () => {
    expect(weekIndex('2027-01-03')).toBe(6)
    expect(calendarGrid('2027-01-03', true)).toEqual([
      '2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03'
    ])
    const dates = calendarGrid('2027-05-15', false)
    expect(dates.length).toBe(42)
    expect(dates[0]).toBe('2027-04-26')
    expect(dates.at(-1)).toBe('2027-06-06')
    expect(dayOffset('2027-03-14', 1)).toBe('2027-03-15')
    expect(monthOffset('2028-01-31', 1)).toBe('2028-02-29')
    expect(monthOffset('2029-03-31', -1)).toBe('2029-02-28')
    expect(validDay('2029-02-29')).toBe(false)
    expect(validDay(['2028-02-29'])).toBe(false)
  })
  it('celebrates leap day in February and never schedules a birthday before birth', () => {
    const pets = [{ id: 'p', birthday: '2024-02-29' }, { id: 'q', birthday: '' }]
    expect(birthdays(pets, 2027)).toMatchObject([{ due_on: '2027-02-28', title: '3 岁生日' }])
    expect(birthdays(pets, 2028)).toMatchObject([{ due_on: '2028-02-29', title: '4 岁生日' }])
    expect(birthdays(pets, 2023)).toEqual([])
  })
  it('exports a single all-day occurrence and escapes user data', () => {
    const output = careCalendar({ id: 'c1', title: '玩耍,球;水\nEND:VEVENT' + '猫'.repeat(60), due_on: '2027-03-01' }, '布丁')
    expect(output).toContain('DTSTART;VALUE=DATE:20270301\r\n')
    expect(output).not.toContain('RRULE')
    expect(output).toContain('玩耍\\,球\\;水\\nEND:VEVENT')
    expect(output.match(/\r\nEND:VEVENT/g)).toHaveLength(1)
    for (const line of output.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  })
})
