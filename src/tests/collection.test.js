import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { useCollectionStore } from '@/stores/collection'
import { useAuthStore } from '@/stores/auth'
import * as api from '@/api/collection'

vi.mock('@/api/collection', () => ({
  getFavorites: vi.fn(), saveFavorites: vi.fn(), deleteFavorite: vi.fn()
}))

describe('collection', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('bounds and deduplicates history and keeps guest and account data separate', async () => {
    const store = useCollectionStore()
    for (let n = 0; n < 40; n++) store.remember(String(n))
    store.remember('25')
    expect(store.recent).toHaveLength(24)
    expect(store.recent[0]).toBe('25')
    await store.toggle('a')
    setActivePinia(createPinia())
    const restored = useCollectionStore()
    expect(restored.favorites).toEqual(['a'])
    api.getFavorites.mockResolvedValue({ ids: ['b'] })
    useAuthStore().user = { id: '1' }
    await flushPromises()
    expect(restored.recent).toEqual([])
    expect(restored.favorites).toEqual(['b'])
    api.saveFavorites.mockResolvedValue({ ids: ['a', 'b'] })
    await restored.importGuest()
    expect(restored.favorites).toEqual(['a', 'b'])
    useAuthStore().user = null
    expect(restored.favorites).toEqual([])
    expect(restored.recent).toHaveLength(24)
    restored.clearHistory()
    expect(restored.recent).toEqual([])
  })

  it('drops late responses from a previous account, and retains the last known list on failure', async () => {
    let done
    const store = useCollectionStore()
    api.getFavorites.mockReturnValueOnce(new Promise(resolve => { done = resolve }))
    api.getFavorites.mockResolvedValueOnce({ ids: ['b'] })
    const auth = useAuthStore()
    auth.user = { id: '1' }
    auth.user = { id: '2' }
    await flushPromises()
    done({ ids: ['a'] })
    await flushPromises()
    expect(store.favorites).toEqual(['b'])
    api.deleteFavorite.mockRejectedValue(new Error('offline'))
    await store.toggle('b')
    expect(store.favorites).toEqual(['b'])
    expect(store.error).toBeTruthy()
  })
})
