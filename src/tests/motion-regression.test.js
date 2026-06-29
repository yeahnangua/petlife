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

  it('pre-hides homepage scroll reveal targets before their trigger fires', () => {
    const source = readSource('src/views/HomeView.vue')

    expect(source).toContain('const revealItems = gsap.utils.toArray')
    expect(source).toContain('gsap.set(revealItems')
    expect(source).toContain("start: 'top 96%'")
  })

  it('animates product summary before the spec and notes blocks', () => {
    const source = readSource('src/views/ProductDetailView.vue')

    expect(source).toContain(".from('.detail__spec-entry, .detail__notes'")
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
    expect(source).toContain(".from('.detail__spec-entry, .detail__notes', { autoAlpha: 0, duration: 0.28 }")
    expect(source).not.toContain(".from('.detail__spec-entry, .detail__notes', {\n        autoAlpha: 0,\n        y: 30")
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
    expect(source).toContain('grid-template-rows: auto minmax(0, 1fr) auto;')
    expect(source).toContain('.consult__messages {')
    expect(source).toContain('grid-row: -2 / -1;')
    expect(source).toContain('overflow-y: auto;')
    expect(source).toContain('scrollbar-width: none;')
    expect(source).toContain('.consult__messages::-webkit-scrollbar')
    expect(source).toContain('overflow: hidden;')
  })

  it('adds the shared GSAP motion helper to category, service, and order pages', () => {
    const pages = [
      'src/views/CategoryView.vue',
      'src/views/ServiceView.vue',
      'src/views/OrderListView.vue'
    ]

    pages.forEach((path) => {
      const source = readSource(path)

      expect(source).toContain("import { gsap, useGsapMotion } from '@/composables/useGsapMotion'")
      expect(source).toContain('const motionRoot = ref(null)')
      expect(source).toContain('useGsapMotion(')
      expect(source).toContain('ref="motionRoot"')
    })
  })

  it('replays only the result stack when filters change on motion-enabled catalog pages', () => {
    const categorySource = readSource('src/views/CategoryView.vue')
    const serviceSource = readSource('src/views/ServiceView.vue')
    const orderSource = readSource('src/views/OrderListView.vue')

    expect(categorySource).toContain('watch(categoryResultKey, animateCategoryResults')
    expect(categorySource).toContain("querySelectorAll('.category__grid > *')")
    expect(serviceSource).toContain('watch(serviceListKey, animateServiceResults')
    expect(serviceSource).toContain("querySelectorAll('.service__list > *')")
    expect(orderSource).toContain('watch(orderListKey, animateOrderResults')
    expect(orderSource).toContain("querySelectorAll('.orders__stack > *')")
  })
})
