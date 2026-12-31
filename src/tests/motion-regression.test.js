import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSource(path) {
  return readFileSync(resolve(process.cwd(), path), 'utf8')
}

describe('GSAP motion regressions', () => {
  it('keeps homepage quick entries in stable icon and label rows', () => {
    const source = readSource('src/views/HomeView.vue')

    expect(source).toContain('grid-template-rows: 46px 18px;')
    expect(source).toContain('min-height: 76px;')
  })

  it('renders home products without waiting for the animation library', () => {
    const source = readSource('src/views/HomeView.vue')
    expect(source).not.toContain('useGsapMotion')
    expect(source).toContain('prefers-reduced-motion: no-preference')
    expect(source).toContain('fetchpriority="high"')
  })

  it('animates product summary before the spec and notes blocks', () => {
    const source = readSource('src/views/ProductDetailView.vue')

    const summary = source.indexOf(".from('.detail__summary'")
    expect(summary).toBeGreaterThan(-1)
    expect(source.indexOf(".from('.detail__spec-entry, .detail__notes'")).toBeGreaterThan(summary)
    expect(source).not.toContain("ScrollTrigger.batch('.detail__spec-entry, .detail__notes")
  })

  it('does not use scroll-triggered reveal animations on product detail content', () => {
    const source = readSource('src/views/ProductDetailView.vue')

    expect(source).not.toContain('ScrollTrigger.batch(')
    expect(source).not.toContain('scrollTrigger: {')
  })

  it('keeps product spec blocks close to the summary without downward motion', () => {
    const source = readSource('src/views/ProductDetailView.vue')

    expect(source).toContain('gap: var(--space-4);')
    const specTween = source.split('\n').find(line => line.includes(".from('.detail__spec-entry, .detail__notes'"))
    expect(specTween).toBeDefined()
    expect(specTween).not.toMatch(/\by:|autoAlpha: 0\b/)
  })

  it('keeps AI consult at viewport height and scrolls only the message area', () => {
    const appSource = readSource('src/App.vue')
    const routerSource = readSource('src/router/index.js')
    const source = readSource('src/views/AiConsultView.vue')

    expect(routerSource).toContain("meta: { title: 'AI客服', lockViewport: true }")
    expect(appSource).toContain("'app--viewport-locked'")
    expect(appSource).toContain("'app__viewport--locked'")
    expect(appSource).toContain('grid-template-rows: auto minmax(0, 1fr);')
    expect(appSource).toContain('overflow: hidden;')
    expect(source).toContain('height: 100%;')
    expect(source).toContain('grid-template-rows: minmax(0, 1fr) auto;')
    expect(source).toContain('.consult__messages {')
    expect(source).toContain('overflow-y: auto;')
    expect(source).toContain('scrollbar-width: none;')
    expect(source).toContain('.consult__messages::-webkit-scrollbar')
    expect(source).toContain('overflow: hidden;')
  })

  it.each(['Category', 'ProductList', 'Service', 'OrderList'])(
    'keeps %s results visible while loading and animates them separately from the toolbar', (page) => {
      const source = readSource('src/views/' + page + 'View.vue')
      expect(source).toContain('useListMotion(motionRoot, {')
      expect(source).toContain('ref="motionRoot"')
      expect(source).toContain('page-staged')
      expect(source).not.toMatch(/intro-pending|visibility: hidden|autoAlpha: 0\b/)
    }
  )
})
