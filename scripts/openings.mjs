import assert from 'node:assert/strict'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from './local-preview.mjs'

const engine = process.env.SMOKE_BROWSER || 'chromium'
const { shop, close } = await preview()
const browser = await ({ chromium, firefox, webkit })[engine].launch(
  engine === 'chromium' ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}
)
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const issues = []
  page.on('pageerror', error => issues.push(error.message))
  await page.goto(shop + '/openings')
  await page.locator('#main-content').getByRole('heading', { name: '按时间找门店' }).waitFor()
  assert.equal(await page.locator('.openings__days button').count(), 7)
  assert.equal(await page.locator('.openings__store').count(), 2)
  assert.ok(await page.locator('.openings__slots button').count() > 0)
  await page.locator('.openings__days button').nth(1).click()
  const selectedDate = await page.locator('.openings__days button.active small').textContent()
  await page.locator('.openings__slots button').first().click()
  await page.waitForURL('**/#/service?*')
  await page.locator('.service-row').first().click()
  await page.waitForURL('**/#/service/*?*')
  await page.locator('.sdetail__store--active').waitFor()
  await page.locator('.sdetail__slot[aria-pressed=true]').waitFor()
  assert.equal(await page.locator('.sdetail__date--active').getAttribute('aria-pressed'), 'true')
  assert.match(await page.url(), new RegExp(`date=${selectedDate}`))
  assert.deepEqual(issues, [])
  console.log(engine, 'passed seven-day openings, store selection and service handoff')
} finally {
  await browser.close()
  close()
}
