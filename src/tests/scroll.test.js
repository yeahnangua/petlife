import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createScrollBehavior } from '@/router/scroll'

const list = { name: 'product-list', path: '/products', query: {} }
const detail = { name: 'product-detail', path: '/product/test', query: {} }
const saved = { top: 400, left: 0 }

describe('returning to lists', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = '<main id="main-content"><section data-restore-list="product-list" aria-busy="true"><a href="#/product/test">product</a></section></main>'
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.replaceChildren()
  })

  it('defers restoration while the data or container layout is pending', async () => {
    const done = vi.fn()
    const pending = createScrollBehavior()(list, detail, saved).then(done)
    await vi.advanceTimersByTimeAsync(300)
    expect(done).not.toHaveBeenCalled()
    document.querySelector('section').setAttribute('aria-busy', 'false')
    await vi.advanceTimersByTimeAsync(50)
    await pending
    expect(done).toHaveBeenCalledWith(saved)
  })

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown', 'input'])('respects %s before the response arrives', async type => {
    const pending = createScrollBehavior()(list, detail, saved)
    window.dispatchEvent(new Event(type))
    await expect(pending).resolves.toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels a pending layout when navigating again, and preserves position on filter changes', async () => {
    const behavior = createScrollBehavior()
    document.querySelector('section').setAttribute('aria-busy', 'false')
    const pending = behavior(list, detail, saved)
    expect(behavior(detail, list)).toEqual({ top: 0 })
    await expect(pending).resolves.toBe(false)
    expect(behavior(list, { ...list, query: { sort: 'popular' } })).toBe(false)
    expect(behavior(list, { ...list, query: { page: '2' } })).toEqual({ top: 0 })
  })
})
