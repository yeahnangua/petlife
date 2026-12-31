import { expect, it } from 'vitest'
import { nearbyOpenings, openingDays, sameOpening, selection } from '@/lib/openings'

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

it('suggests up to three openings at the same branch, skipping holds and prioritizing the requested day', () => {
  const entry = { store_id: 'a', booking_date: '2026-12-31', time_slot_id: 'late', start_time: '11:30', status: 'waiting' }
  const held = { ...entry, booking_date: '2027-01-01', status: 'offered' }
  const slots = [
    { id: 'late', start: '11:30', remaining: 2 }, { id: 'morning', start: '10:30', remaining: 1 },
    { id: 'noon', start: '12:00', remaining: 2 }, { id: 'full', start: '11:15', remaining: 0 }
  ]
  const calendar = {
    dates: ['2026-12-31', '2027-01-01', '2027-01-02'],
    stores: [{ id: 'b', days: [slots, slots, slots] }, { id: 'a', days: [slots, slots, slots] }]
  }
  expect(nearbyOpenings(calendar, entry, [entry, held]).map(slot => slot.key))
    .toEqual(['2026-12-31/noon', '2026-12-31/morning', '2027-01-01/noon'])
  const occupied = [{ store_id: 'a', booking_date: entry.booking_date, time_slot_id: 'noon' },
    { store_id: 'b', booking_date: entry.booking_date, time_slot_id: 'morning' }]
  expect(nearbyOpenings(calendar, entry, [entry, held], occupied).map(slot => slot.key))
    .toEqual(['2026-12-31/morning', '2027-01-01/noon', '2027-01-01/morning'])
  expect(nearbyOpenings(calendar, { ...entry, store_id: 'closed' }, [])).toEqual([])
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
