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

  it('starts order cards shortly after the order filters begin entering', () => {
    const source = readSource('src/views/OrderListView.vue')

    expect(source).toContain('const orderIntroComplete = ref(false)')
    expect(source).toContain('const orderIntroPending = ref(false)')
    expect(source).toContain('let pendingOrderResults = false')
    expect(source).toContain('function releaseOrderCards()')
    expect(source).toContain("const currentOrderItems = gsap.utils.toArray('.orders__stack > *')")
    expect(source).toContain('currentOrderItems.some((item) => !orderItems.includes(item))')
    expect(source).toContain('orderIntroPending.value = false')
    expect(source).toContain('pendingOrderResults = false')
    expect(source).toContain("'orders--intro-pending': orderIntroPending")
    expect(source).toContain('.orders--intro-pending .orders__stack > *')
    expect(source).toContain(".from('.orders__status'")
    expect(source).toContain('gsap.set(orderItems')
    expect(source).toContain('if (!orderIntroComplete.value)')
    expect(source).toContain('pendingOrderResults = true')
    expect(source).toContain(".call(releaseOrderCards, null, '<0.14')")
    expect(source).toContain('tl.to(orderItems')
    expect(source).toContain("}, '<0.02')")
    expect(source).not.toContain("}, '-=0.08')")
    expect(source).toContain("clearProps: 'transform,opacity,visibility'")
  })

  it('starts service cards shortly after the service filters begin entering', () => {
    const source = readSource('src/views/ServiceView.vue')

    expect(source).toContain('const serviceIntroComplete = ref(false)')
    expect(source).toContain('const serviceIntroPending = ref(false)')
    expect(source).toContain('let pendingServiceResults = false')
    expect(source).toContain('function releaseServiceCards()')
    expect(source).toContain("const currentServiceItems = gsap.utils.toArray('.service__list > *')")
    expect(source).toContain('currentServiceItems.some((item) => !serviceItems.includes(item))')
    expect(source).toContain('serviceIntroPending.value = false')
    expect(source).toContain('pendingServiceResults = false')
    expect(source).toContain("'service--intro-pending': serviceIntroPending")
    expect(source).toContain('.service--intro-pending .service__list > *')
    expect(source).toContain(".from('.service__categories'")
    expect(source).toContain('gsap.set(serviceItems')
    expect(source).toContain('if (!serviceIntroComplete.value)')
    expect(source).toContain('pendingServiceResults = true')
    expect(source).toContain(".call(releaseServiceCards, null, '<0.14')")
    expect(source).toContain('tl.to(serviceItems')
    expect(source).toContain("}, '<0.02')")
    expect(source).not.toContain("}, '-=0.08')")
    expect(source).toContain("clearProps: 'transform,opacity,visibility'")
  })

  it('keeps category product cards visible after the intro result watcher queues', () => {
    const source = readSource('src/views/CategoryView.vue')

    expect(source).toContain('const categoryIntroComplete = ref(false)')
    expect(source).toContain('const categoryIntroPending = ref(false)')
    expect(source).toContain('let pendingCategoryResults = false')
    expect(source).toContain('function releaseCategoryCards()')
    expect(source).toContain("const currentGridItems = gsap.utils.toArray('.category__grid > *')")
    expect(source).toContain('currentGridItems.some((item) => !gridItems.includes(item))')
    expect(source).toContain('categoryIntroPending.value = false')
    expect(source).toContain('pendingCategoryResults = false')
    expect(source).toContain("'category--intro-pending': categoryIntroPending")
    expect(source).toContain('.category--intro-pending .category__grid > *')
    expect(source).toContain('gsap.set(gridItems')
    expect(source).toContain('if (!categoryIntroComplete.value)')
    expect(source).toContain('pendingCategoryResults = true')
    expect(source).toContain(".call(releaseCategoryCards, null, '<0.14')")
    expect(source).toContain('tl.to(gridItems')
    expect(source).toContain("}, '<0.02')")
    expect(source).toContain('gsap.fromTo(')
    expect(source).toContain("clearProps: 'transform,opacity,visibility'")
  })
})
