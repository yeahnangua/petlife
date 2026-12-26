// Verify the production dependency graph, independent reads and recovery with real HTTP.
import assert from 'node:assert/strict'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from './local-preview.mjs'

const engine = process.env.SMOKE_BROWSER || 'chromium'
const browserType = { chromium, firefox, webkit }[engine]
const { shop, admin, ctx, close } = await preview()
let browser
const errors = []

async function openPage(base) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block'
  })
  page.setDefaultTimeout(8000)
  page.on('pageerror', err => errors.push(err.message))
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin
    ? route.continue() : route.abort())
  return page
}

async function budget(page, site, js, css) {
  if (engine !== 'chromium') return
  const resources = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(entry => /\.(js|css)$/.test(entry.name))
    .map(entry => ({ file: entry.name.split('/').pop(), bytes: entry.decodedBodySize })))
  for (const [ext, limit] of Object.entries({ js, css })) {
    const files = resources.filter(r => r.file.endsWith('.' + ext))
    const size = files.reduce((sum, r) => sum + r.bytes, 0)
    console.log(site, ext, size, 'decoded bytes over', files.length, 'requests')
    assert.ok(size > 0 && size <= limit, JSON.stringify(files))
  }
  assert.ok(!resources.some(r => /^tf-|^motion-|AdminView-|^DashboardView-/.test(r.file)))
}

try {
  browser = await browserType.launch(browserType === chromium
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
  const home = await openPage(shop)
  const services = Promise.withResolvers()
  let products = 0
  home.on('request', req => { if (new URL(req.url()).pathname === '/api/public/products') products++ })
  await home.route('**/api/public/services?**', async route => {
    await services.promise
    await route.fulfill({ status: 503, json: { message: '服务暂不可用' } })
  }, { times: 1 })
  await home.goto(shop + '/')
  await home.locator('.product-card__title').first().waitFor()
  await home.locator('.service-grid[aria-label="正在加载服务"]').waitFor()
  services.resolve()
  await home.getByRole('button', { name: '重新加载服务' }).click()
  await home.locator('.service-row').first().waitFor()
  assert.equal(products, 1)
  await budget(home, 'home', 245000, 46000)
  await home.close()

  const detail = await openPage(shop)
  const stores = Promise.withResolvers()
  await detail.route('**/api/public/stores', async route => {
    await stores.promise
    await route.abort()
  }, { times: 1 })
  let details = 0
  detail.on('request', req => { if (req.url().endsWith('/api/public/services/s-001')) details++ })
  await detail.goto(shop + '/service/s-001')
  await detail.locator('.sdetail__price-row').waitFor()
  const button = detail.locator('.sdetail__book-btn')
  assert.ok(await button.isDisabled())
  stores.resolve()
  await detail.getByRole('button', { name: '重新查询门店', exact: true }).click()
  await detail.locator('.sdetail__date-remaining').first().waitFor()
  assert.equal(details, 1)
  await detail.locator('.sdetail__date').nth(1).click()
  await detail.locator('.sdetail__book-btn:enabled').waitFor()
  const slots = Promise.withResolvers()
  const stalled = detail.waitForRequest('**/api/public/stores/*/slots?**')
  const released = detail.waitForResponse(r => r.url().includes('/slots?') && r.headers()['x-slow'] === 'yes')
  await detail.route('**/api/public/stores/*/slots?**', async route => {
    const response = await route.fetch()
    await slots.promise
    await route.fulfill({ response, headers: { ...response.headers(), 'x-slow': 'yes' } })
  }, { times: 1 })
  await detail.locator('.sdetail__date').nth(2).click()
  await stalled
  assert.ok(await button.isDisabled())
  await detail.goto(shop + '/service/s-002')
  await detail.locator('.sdetail__date-remaining').first().waitFor()
  slots.resolve()
  await released
  await detail.waitForLoadState('networkidle')
  assert.equal(await detail.locator('.sdetail__date').first().getAttribute('aria-pressed'), 'true')
  await detail.close()

  const staff = await openPage(admin)
  const queue = admin + '/orders?status=pendingShipment'
  await staff.goto(queue)
  await staff.locator('input[type=password]').fill(ctx.adminKey)
  await budget(staff, 'login', 150000, 13000)
  await staff.route('**/assets/OrderAdminView-*.js', route => route.abort())
  await staff.getByRole('button', { name: '进入后台' }).click()
  await staff.getByText('已登录，页面加载失败。请刷新后继续。').waitFor()
  await staff.unroute('**/assets/OrderAdminView-*.js')
  await staff.getByRole('button', { name: '刷新', exact: true }).click()
  await staff.waitForURL(queue)
  assert.equal(await staff.getByLabel('订单状态').inputValue(), 'pendingShipment')
  await staff.close()
  assert.deepEqual(errors, [])
  console.log(engine, 'passed slow reads, selective retries and admin asset recovery')
} finally {
  await browser?.close()
  close()
}
