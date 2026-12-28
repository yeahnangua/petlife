import { describe, expect, it } from 'vitest'
import { firstOpening } from '@/lib/home'
import { productFilters } from '@/composables/useProductBrowser'

describe('home discovery', () => {
  it('compares branches before recommending a time and keeps the pet and slot when leaving home', () => {
    const calendar = {
      dates: ['2026-12-31', '2027-01-01'],
      stores: [
        { id: 's1', days: [[], [{ id: 's', start: '14:30', remaining: 5 }]] },
        { id: 's2', name: '东门', days: [[{ remaining: 0 }], [{ id: 't', start: '09:30', remaining: 1 }]] }
      ]
    }
    expect(firstOpening(calendar, 'dog')).toEqual({
      time: '明天 09:30', store: '东门',
      to: { path: '/service', query: { date: '2027-01-01', pet: 'dog', store: 's2', slot: 't', start: '09:30' } }
    })
    expect(firstOpening({ dates: ['2026-12-31'], stores: [] }, 'cat')).toBeNull()
    expect(firstOpening(null, 'cat')).toBeNull()
  })
  it('combines price history with availability, species, category and budget', () => {
    expect(productFilters({ drops: '1', available: '1', pet: 'dog', category: 'toy', maxPrice: '60' }))
      .toMatchObject({ drops: '1', available: '1', petType: 'dog', categoryId: 'toy', maxPrice: '60' })
    expect(productFilters({ drops: ['1'] }).drops).toBe('')
  })
})
