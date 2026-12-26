import { describe, expect, it } from 'vitest'
import { products } from '@/mocks'
import {
  createVisualSearchRecord,
  loadVisualSearchHistory,
  saveVisualSearchHistory,
  rankVisualSearchMatches,
  toggleVisualSearchFavorite,
  upsertVisualSearchHistory
} from '@/lib/visualSearch'

describe('visual search helpers', () => {
  it('ranks in-stock matches for the active pet type with similarity metadata', () => {
    const matches = rankVisualSearchMatches({
      products,
      petType: 'cat',
      imageSimilarities: {
        'p-001': 90,
        'p-002': 50,
        'p-004': 20
      },
      aiSimilarities: {
        'p-001': 96,
        'p-002': 70,
        'p-004': 30
      },
      limit: 3
    })

    expect(matches).toHaveLength(3)
    expect(matches[0].product.petType).toBe('cat')
    expect(matches[0].similarity).toBeGreaterThan(matches[2].similarity)
    expect(matches[0].aiSimilarity).toBe(96)
    expect(matches[0].labels).toContain('猫咪')
    expect(matches.every((match) => match.product.stockStatus !== 'soldOut')).toBe(true)
  })

  it('uses AI display labels instead of raw English recognition labels', () => {
    const matches = rankVisualSearchMatches({
      products,
      petType: 'cat',
      recognition: {
        labels: ['tabby cat', 'packet package'],
        displayLabels: ['猫咪', '主粮包装']
      },
      aiSimilarities: {
        'p-001': 92
      },
      imageSimilarities: {
        'p-001': 70
      },
      limit: 1
    })

    expect(matches[0].labels).toEqual(expect.arrayContaining(['猫咪', '主粮包装']))
    expect(matches[0].labels).not.toContain('tabby cat')
    expect(matches[0].labels).not.toContain('packet package')
    expect(matches[0].reason).toContain('AI识别')
  })

  it('keeps food package searches on main-food products when image similarity is noisy', () => {
    const matches = rankVisualSearchMatches({
      products,
      petType: 'cat',
      recognition: {
        petType: 'cat',
        categoryHints: ['food'],
        displayLabels: ['猫粮', '主粮包装']
      },
      imageSimilarities: {
        'p-001': 60,
        'p-007': 99
      },
      limit: 1
    })

    expect(matches[0].product.id).toBe('p-001')
    expect(matches[0].labels).toEqual(expect.arrayContaining(['猫粮', '主粮包装']))
  })

  it('fills remaining result slots after category matches before AI returns', () => {
    const matches = rankVisualSearchMatches({
      products,
      petType: 'dog',
      recognition: {
        petType: 'dog',
        categoryHints: ['food'],
        displayLabels: ['狗粮', '犬粮包装']
      },
      imageSimilarities: {
        'p-005': 40
      },
      limit: 6
    })

    expect(matches).toHaveLength(6)
    expect(matches[0].product.id).toBe('p-005')
    expect(matches[0].similarity).toBeGreaterThanOrEqual(85)
    expect(matches[0].imageSimilarity).toBe(40)
    expect(matches[0].recognitionSimilarity).toBeGreaterThanOrEqual(85)
  })

  it('treats all-pet food recognition as compatible with cat and dog food', () => {
    const matches = rankVisualSearchMatches({
      products,
      recognition: {
        petType: 'all',
        categoryHints: ['food'],
        labels: ['宠物干粮'],
        keywords: ['主粮'],
        displayLabels: ['宠物主粮', '主粮包装']
      },
      limit: 6
    })

    expect(matches).toHaveLength(6)
    expect(matches.slice(0, 2).map((match) => match.product.id)).toEqual(['p-001', 'p-005'])
    expect(matches[0].similarity).toBeGreaterThanOrEqual(80)
    expect(matches[1].similarity).toBeGreaterThanOrEqual(80)
  })

  it('does not include AI explanation text in visual search match reasons', () => {
    const matches = rankVisualSearchMatches({
      products,
      petType: 'cat',
      aiSimilarities: {
        'p-001': 92
      },
      aiReasons: {
        'p-001': '识别标签和猫粮主粮高度相关'
      },
      limit: 1
    })

    expect(matches[0].reason).toContain('AI 92%')
    expect(matches[0].reason).not.toContain('识别标签和猫粮主粮高度相关')
  })

  it('combines image similarity and AI similarity with AI weighted higher by default', () => {
    const matches = rankVisualSearchMatches({
      products,
      petType: 'dog',
      recognition: {
        displayLabels: ['耐咬玩具']
      },
      imageSimilarities: {
        'p-005': 96,
        'p-006': 40
      },
      aiSimilarities: {
        'p-005': 20,
        'p-006': 90
      },
      limit: 2
    })

    expect(matches[0].product.id).toBe('p-006')
    expect(matches[0].similarity).toBe(70)
    expect(matches[0].imageSimilarity).toBe(40)
    expect(matches[0].aiSimilarity).toBe(90)
    expect(matches[0].tagSimilarity).toBeUndefined()
    expect(matches[0].reason).toContain('AI 90%')
    expect(matches[0].reason).toContain('图片 40%')
  })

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
  it('uses identical covers even with noisy hints and filters zero stock', () => {
    const result = rankVisualSearchMatches({
      products: [
        { id: 'food', category: 'food', stock: 3, petType: 'dog' },
        { id: 'toy', category: 'toy', stock: 2, petType: 'dog' },
        { id: 'gone', category: 'food', stock: 0, petType: 'dog' }
      ],
      recognition: { petType: 'dog', categoryHints: ['food'] },
      imageSimilarities: { toy: 100, food: 50, gone: 100 }
    })
    expect(result.map(item => item.product.id)).toEqual(['toy', 'food'])
  })

  it('ignores malformed history, preserves stars on reranking and handles full storage', () => {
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
