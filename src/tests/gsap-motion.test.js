import { describe, expect, it, vi } from 'vitest'

describe('useGsapMotion', () => {
  it('skips setup when the root element is missing or reduced motion is preferred', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })))

    const { createMotionContext } = await import('@/composables/useGsapMotion')
    const setup = vi.fn()

    const context = createMotionContext(null, setup)

    expect(context).toBeNull()
    expect(setup).not.toHaveBeenCalled()

    vi.unstubAllGlobals()
  })
})
