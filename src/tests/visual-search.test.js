import { describe, expect, it } from 'vitest'
import { products } from '@/mocks'
import {
  createVisualSearchRecord,
  loadVisualSearchHistory,
  saveVisualSearchHistory,
  toggleVisualSearchFavorite,
  upsertVisualSearchHistory
} from '@/lib/visualSearch'

describe('visual search helpers', () => {
  it('prepends a new history record and limits history to twenty items', () => {
    const existing = Array.from({ length: 20 }, (_, index) =>
      createVisualSearchRecord({
        id: `old-${index}`,
        imageUrl: `/images/old-${index}.jpg`,
        labels: ['旧记录'],
        matches: products.slice(0, 1),
        searchedAt: `2026-06-${String(index + 1).padStart(2, '0')}T08:00:00.000Z`
      })
    )

    const next = upsertVisualSearchHistory(existing, {
      id: 'new-record',
      imageUrl: '/images/new.jpg',
      labels: ['猫粮', '包装识别'],
      matches: products.slice(0, 2),
      searchedAt: '2026-06-23T08:00:00.000Z'
    })

    expect(next).toHaveLength(20)
    expect(next[0]).toMatchObject({
      id: 'new-record',
      thumbUrl: '/images/new.jpg',
      resultCount: 2,
      topProductId: products[0].id
    })
    expect(next.find((item) => item.id === 'old-19')).toBeUndefined()
  })

  it('toggles favorite state without changing other records', () => {
    const history = [
      createVisualSearchRecord({ id: 'a', imageUrl: '/a.jpg', labels: ['猫粮'], matches: products.slice(0, 1) }),
      createVisualSearchRecord({ id: 'b', imageUrl: '/b.jpg', labels: ['玩具'], matches: products.slice(1, 2) })
    ]

    const next = toggleVisualSearchFavorite(history, 'b')

    expect(next[0].favorite).toBe(false)
    expect(next[1].favorite).toBe(true)
  })

  it('ignores malformed history, preserves stars on updates and handles full storage', () => {
    const saved = { id: 'photo', thumbUrl: '/images/a.jpg', favorite: true, labels: ['猫'] }
    const broken = { ...saved, labels: [null] }
    const storage = {
      getItem: () => JSON.stringify([null, saved, broken]),
      setItem: () => { throw new Error('quota') }
    }
    expect(loadVisualSearchHistory(storage)).toEqual([saved])
    expect(upsertVisualSearchHistory([saved], { id: 'photo' })[0].favorite).toBe(true)
    expect(saveVisualSearchHistory([saved], storage)).toBe(false)
  })
})
