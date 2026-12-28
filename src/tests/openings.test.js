import { expect, it } from 'vitest'
import { openingDays, sameOpening, selection } from '@/lib/openings'

it('rolls over the year, counts seats separately from starts and puts earlier branches first', () => {
  const calendar = {
    dates: ['2026-12-31','2027-01-01'],
    stores: [
      { id: 'a', days: [[], [{ start: '12:00', remaining: 2 }, { start: '18:00', remaining: 3 }]] },
      { id: 'b', days: [[], [{ start: '11:59', remaining: 1 }]] }
    ]
  }
  const [today, next] = openingDays(calendar)
  expect(today).toMatchObject({ seats: 0, slots: 0 })
  expect(next).toMatchObject({ label: '明天', date: '2027-01-01', seats: 6, slots: 3 })
  expect(next.stores.map(item => item.id)).toEqual(['b','a'])
  expect(openingDays(calendar, 'a', 'morning')[1].slots).toBe(0)
  expect(openingDays(calendar, '', 'afternoon')[1].seats).toBe(2)
  expect(openingDays(calendar, 'a', 'evening')[1].seats).toBe(3)
})

it('allows old links without start times and rejects changed branches, days and starts', () => {
  const choice = { store: 'a', slot: 't', date: '2027-01-01' }
  const current = { id: 't', start: '10:00' }
  expect(sameOpening(choice, 'a', choice.date, current)).toBe(true)
  expect(sameOpening({ ...choice, start: '12:00' }, 'a', choice.date, current)).toBe(false)
  expect(sameOpening(choice, 'b', choice.date, current)).toBe(false)
  expect(sameOpening(choice, 'a', '2027-01-02', current)).toBe(false)
  expect(sameOpening(selection({ ...choice, slot: ['t'] }), 'a', choice.date, current)).toBe(false)
})
