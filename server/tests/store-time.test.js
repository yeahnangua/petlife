import { describe, expect, it } from 'vitest'
import { getStoreDateTime, isStoreSlotStarted } from '../src/utils/storeTime.js'

describe('store time rules', () => {
  it('formats the Beijing calendar date and clock independently of the host timezone', () => {
    const clock = getStoreDateTime(new Date('2026-04-22T01:59:59.000Z'))

    expect(clock).toEqual({ date: '2026-04-22', time: '09:59:59' })
  })

  it('marks a slot started only when its date is today and its start has passed', () => {
    const now = new Date('2026-04-22T04:00:00.000Z') // 12:00 in Beijing

    expect(isStoreSlotStarted('2026-04-22', { start_time: '10:00' }, now)).toBe(true)
    expect(isStoreSlotStarted('2026-04-22', { start_time: '12:00' }, now)).toBe(true)
    expect(isStoreSlotStarted('2026-04-22', { start_time: '14:30' }, now)).toBe(false)
    expect(isStoreSlotStarted('2026-04-23', { start_time: '10:00' }, now)).toBe(false)
  })
})
