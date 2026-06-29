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
})
