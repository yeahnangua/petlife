// Build both sites first. All requests stay on disposable loopback servers.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { chromium } from 'playwright'
import { preview } from './local-preview.mjs'

const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const storefront = [
  '/login', '/', '/category', '/products', '/product/p-001', '/service', '/service/s-001',
  '/search', '/collection', '/cart', '/order/confirm', '/orders', '/orders/order_001',
  '/bookings/booking_001', '/profile', '/profile/edit', '/member', '/addresses',
  '/addresses/new', '/pets', '/coupons', '/ai-consult'
]
const operations = [
  '/login', '/', '/orders', '/bookings', '/products', '/stores', '/services',
  '/categories', '/time-slots', '/coupons', '/reviews', '/schedule'
]
const widths = [320, 390, 768, 1024, 1360]
const failures = []
const { shop, admin, ctx, close } = await preview()
let browser

async function audit(base, paths) {
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(10000)
  const site = base === admin ? 'admin' : 'shop'
  page.on('pageerror', error => failures.push([site, error.message]))
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort())
  for (const path of paths) {
    if (path === '/') {
      if (site === 'admin') {
        await page.locator('input[type=password]').fill(ctx.adminKey)
        await page.getByRole('button', { name: '进入后台' }).click()
      } else {
        await page.locator('[data-test=wechat-demo-login]').click()
      }
      await page.waitForURL('**/#/')
    }
    // A fresh document avoids auditing the previous view during a route transition.
    await page.goto('about:blank')
    await page.goto(base + path, { waitUntil: 'networkidle' })
    assert.equal(new URL(page.url()).hash.split('?')[0], '#' + path, site + path)
    await page.locator('main').first().waitFor()
    await page.addScriptTag({ path: axePath })
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 })
      const state = await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
        return {
          width: document.documentElement.scrollWidth,
          broken: [...document.images].filter(img => img.complete && !img.naturalWidth).map(img => img.alt)
        }
      })
      if (state.width > width + 1 || state.broken.length) failures.push([site, path, width, state])
      if (width !== 390 && width !== 1360) continue
      const issues = await page.evaluate(async () => {
        const { violations } = await window.axe.run({
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
        })
        return violations.map(({ id, nodes }) => [id, nodes.map(node => node.target.join(' '))])
      })
      if (issues.length) failures.push([site, path, width, issues])
    }
  }
  await page.close()
  console.log(`Checked ${paths.length} ${site} pages at ${widths.length} widths, with axe at 390px and 1360px`)
}

try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  const checks = await Promise.allSettled([audit(shop, storefront), audit(admin, operations)])
  for (const check of checks) if (check.status === 'rejected') throw check.reason
  assert.deepEqual(failures, [])
} finally {
  await browser?.close()
  close()
}
