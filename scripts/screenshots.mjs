// Capture the README against temporary data and the same production bundles
// used in the end-to-end suite. Do not connect to a developer's running API.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { preview } from './local-preview.mjs'

const output = resolve(process.argv[2] || 'docs/readme-assets')
const { shop, admin, db, ctx, close } = await preview()
const pictures = new Map()
const errors = []
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 950 }, reducedMotion: 'reduce', serviceWorkers: 'block'
  })
  page.setDefaultTimeout(10000)
  page.on('pageerror', reason => errors.push(reason.message))
  const origins = [shop, admin].map(base => new URL(base).origin)
  await page.route('**/*', r => origins.includes(new URL(r.request().url()).origin) ? r.continue() : r.abort())
  const click = name => page.getByRole('button', { name, exact: true }).click()
  async function capture(name) {
    await page.waitForLoadState('networkidle')
    await page.evaluate(async () => {
      window.scrollTo(0, 0)
      await document.fonts.ready
      await Promise.all([...document.images].filter(img => {
        const box = img.getBoundingClientRect()
        return box.width && box.top < innerHeight && box.bottom > 0
      }).map(img => img.decode()))
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
    })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, name)
    assert.equal(await page.locator('input[type=password]').count(), 0)
    pictures.set(name, await page.screenshot({ animations: 'disabled', caret: 'hide' }))
  }
  // Sample price observations are confined to this process's disposable data.
  const setPrice = db.prepare("UPDATE products SET member_price=? WHERE id='p-001'")
  for (const amount of [228, 235, 225, 242, 229, 219]) setPrice.run(amount)
  await page.goto(shop + '/login')
  await page.locator('[data-test=wechat-demo-login]').click()
  await page.locator('.agenda').getByText('照护待办').waitFor()
  await page.locator('.product-grid .product-card').first().waitFor()
  await capture('desktop-home')
  await page.setViewportSize({ width: 390, height: 844 })
  await capture('mobile-home')
  await page.goto(shop + '/openings')
  await page.locator('.openings__days button').nth(1).click()
  await page.locator('.openings__days button.active').getByText('明天').waitFor()
  await capture('mobile-openings')
  await page.goto(shop + '/products?pet=cat&q=无谷猫粮')
  await page.locator('.recovery button').first().waitFor()
  await capture('mobile-discovery')
  await page.goto(shop + '/product/p-001?watch=price')
  await page.locator('.plot').waitFor()
  await capture('mobile-prices')
  await click('设置降价提醒')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 1440, height: 980 })
  await page.goto(admin + '/schedule?mode=week')
  await page.locator('input[type=password]').fill(ctx.adminKey)
  await click('进入后台')
  await page.locator('.weekly .day').nth(1).click()
  await page.locator('.weekly [data-day]').nth(2).locator('.shift').last().click()
  await page.locator('.weekly details').waitFor()
  await capture('admin-week')
  await page.goto(admin + '/markdowns')
  for (const index of [0, 1, 2]) await page.locator('.listing').nth(index).getByRole('button').click()
  await click('预览调价影响')
  await page.getByText(/预计发送/).waitFor()
  await capture('admin-markdowns')
  assert.deepEqual(errors, [])
  await mkdir(output, { recursive: true })
  for (const [name, data] of pictures) {
    await writeFile(resolve(output, name + '.png'), data)
    console.log(name, data.length)
  }
} finally {
  await browser?.close()
  close()
}
