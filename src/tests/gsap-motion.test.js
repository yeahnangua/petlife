import { effectScope, nextTick, ref } from 'vue'
import { gsap } from 'gsap'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMotionContext, useListMotion } from '@/composables/useGsapMotion'

describe('useGsapMotion', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('skips setup when the root element is missing or reduced motion is preferred', () => {
    vi.stubEnv('MODE', 'development')
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const setup = vi.fn()
    expect(createMotionContext(null, setup)).toBeNull()
    expect(createMotionContext(document.createElement('main'), setup)).toBeNull()
    expect(setup).not.toHaveBeenCalled()
  })

  it('keeps late results visible, replaces just their tween on filter changes and cleans up on exit', async () => {
    vi.stubEnv('MODE', 'development')
    const scope = effectScope()
    const root = ref(null)
    const items = ref(null)
    scope.run(() => useListMotion(root, {
      heading: 'h1', controls: 'nav', results: 'section', items: () => items.value
    }))
    const page = document.createElement('main')
    page.innerHTML = '<h1>Title</h1><nav>Filters</nav><section>Results</section>'
    const [heading, controls, results] = page.children
    try {
      root.value = page
      await nextTick()
      const [titleTween] = gsap.getTweensOf(heading)
      const [controlsTween] = gsap.getTweensOf(controls)
      expect(titleTween.startTime()).toBeLessThan(controlsTween.startTime())
      expect(gsap.getTweensOf(results)).toHaveLength(0)

      items.value = [1, 2]
      await nextTick()
      const [first] = gsap.getTweensOf(results)
      expect(first.delay()).toBeGreaterThan(controlsTween.startTime())
      first.progress(0.1)
      expect(Number(results.style.opacity)).toBeGreaterThan(0.5)
      expect(results.style.visibility).not.toBe('hidden')

      items.value = [2]
      await nextTick()
      expect(gsap.getTweensOf(heading)).toEqual([titleTween])
      expect(gsap.getTweensOf(controls)).toEqual([controlsTween])
      const current = gsap.getTweensOf(results)
      expect(current).toHaveLength(1)
      expect(current[0]).not.toBe(first)
    } finally {
      scope.stop()
    }
    for (const el of page.children) {
      expect(gsap.getTweensOf(el)).toHaveLength(0)
      expect(el.style.opacity).toBe('')
      expect(el.style.transform).toBe('')
    }
  })
})
