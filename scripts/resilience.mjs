// Exercise actual service worker lifecycle and storage events using isolated origins.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { chromium } from 'playwright'
import { preview } from './local-preview.mjs'

const { shop, admin, ctx, close } = await preview()
let browser
const errors = []
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
async function checkLayout(page) {
  await page.addScriptTag({ path: axe })
  for (const width of [320, 1360]) {
    await page.setViewportSize({ width, height: 720 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const issues = await page.evaluate(async () => (await window.axe.run()).violations.map(v => v.id))
    assert.deepEqual(issues, [], page.url() + ' ' + issues.join(', '))
  }
}

try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  context.setDefaultTimeout(8500)
  context.on('page', page => page.on('pageerror', e => errors.push(e.message)))
  const shopper = await context.newPage()
  await shopper.goto(shop.split('#')[0] + 'favicon.svg')
  await shopper.evaluate(() => Promise.all(['another-app', 'petlife-shell-v1:runtime'].map(key => caches.open(key))).then(() => true))
  const path = shop + '/orders?status=pendingShipment'
  await shopper.goto(path)
  await shopper.locator('[data-test=wechat-demo-login]').click()
  await shopper.getByText('商品订单', { exact: true }).waitFor()
  await shopper.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  const keys = await shopper.evaluate(async () => {
    const names = await caches.keys()
    const items = (await Promise.all(names.map(async name => (await caches.open(name)).keys()))).flat()
    return { names, urls: items.map(r => new URL(r.url).pathname) }
  })
  assert.ok(keys.names.includes('another-app'))
  assert.ok(!keys.names.includes('petlife-shell-v1:runtime'))
  assert.deepEqual(keys.urls, ['/offline.html'])
  await context.setOffline(true)
  await shopper.getByText('网络已断开', { exact: false }).waitFor()
  await shopper.reload()
  await shopper.getByText('暂时连不上 PetLife').waitFor()
  assert.equal(shopper.url(), path)
  await checkLayout(shopper)
  if (process.env.SMOKE_SCREENSHOTS) {
    await shopper.setViewportSize({ width: 390, height: 844 })
    await shopper.screenshot({ path: process.env.SMOKE_SCREENSHOTS + '/offline.png' })
  }
  await context.setOffline(false)
  await shopper.getByText('商品订单', { exact: true }).waitFor()
  assert.equal(shopper.url(), path)
  await shopper.route('**/api/auth/session', route => route.fulfill({ status: 503, body: '' }))
  await shopper.reload()
  await shopper.getByText('暂时连不上商城').waitFor()
  await checkLayout(shopper)
  await shopper.getByRole('button', { name: '重新连接' }).click()
  await shopper.getByRole('alert').waitFor()
  await shopper.unroute('**/api/auth/session')
  await shopper.getByRole('button', { name: '重新连接' }).click()
  await shopper.getByText('商品订单', { exact: true }).waitFor()
  assert.equal(shopper.url(), path)
  console.log('Passed first-visit offline reload, cache isolation, automatic reconnect and gateway outage recovery')

  const profile = await context.newPage()
  await profile.goto(shop + '/profile')
  await profile.getByText('退出登录', { exact: true }).click()
  await shopper.locator('[data-test=wechat-demo-login]').waitFor()
  assert.equal(await shopper.getByText('商品订单', { exact: true }).count(), 0)
  await shopper.goto(shop + '/expired-shop-page')
  await shopper.getByText('找不到这个页面').waitFor()
  await checkLayout(shopper)
  await shopper.getByText('返回首页').click()
  await shopper.locator('#trending').waitFor()
  const staff = await context.newPage()
  const adminCalls = []
  staff.on('request', request => {
    if (request.url().includes('/api/admin/') && request.headers()['x-admin-key']) {
      adminCalls.push([request.method(), new URL(request.url()).pathname])
    }
  })
  await staff.goto(admin + '/')
  await staff.evaluate(() => localStorage.setItem('petlife.admin.key', 'discard-this-key'))
  await staff.reload()
  assert.equal(await staff.evaluate(() => localStorage.getItem('petlife.admin.key')), null)
  await staff.locator('input[type=password]').fill(ctx.adminKey)
  await staff.getByRole('button', { name: '进入后台' }).click()
  await staff.locator('[data-test=logout]').waitFor()
  await staff.locator('[data-test=stat-orders]').waitFor()
  assert.deepEqual(adminCalls, [['POST', '/api/admin/session']])
  assert.equal(await staff.evaluate(key => JSON.stringify(localStorage).includes(key), ctx.adminKey), false)
  const cookies = await context.cookies(new URL('/api/admin/dashboard', admin).href)
  assert.ok(cookies.some(cookie => cookie.name === 'petlife_staff' && cookie.httpOnly))
  const other = await context.newPage()
  await other.goto(admin + '/expired-admin-page')
  await other.getByText('找不到这个页面').waitFor()
  await checkLayout(other)
  await other.getByText('返回首页').click()
  await other.locator('[data-test=logout]').waitFor()
  await staff.locator('[data-test=logout]').click()
  await other.locator('input[type=password]').waitFor()
  assert.equal(await other.locator('[data-test=logout]').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Passed cross-tab logout and broken links on both sites')
} finally {
  await browser?.close()
  close()
}
