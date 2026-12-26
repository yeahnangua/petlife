// Exercise production assets against disposable, locally seeded data.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createApp } from '../server/src/app.js'
import { createTestContext } from '../server/tests/helpers/createTestContext.js'

const express = createRequire(new URL('../server/package.json', import.meta.url))('express')
const ctx = createTestContext()
const api = createApp({
  ...ctx, aiApiKey: '', imageSearchApiKey: '', visionApiKey: '',
  wechatOfficialAccountAppId: '', wechatOfficialAccountAppSecret: ''
})
const db = api.locals.db
const servers = []
let browser

async function serve(directory) {
  const site = express()
  site.use(express.static(resolve(directory)))
  site.use(api)
  const http = site.listen(0, '127.0.0.1')
  servers.push(http)
  await once(http, 'listening')
  return 'http://127.0.0.1:' + http.address().port + '/#'
}

const issues = []
async function openPage(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(8000)
  page.on('pageerror', (error) => issues.push(error.message))
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  return page
}

async function checkPage(page, name) {
  const bounds = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
  assert.ok(bounds[0] <= bounds[1], name + ' horizontal overflow ' + bounds)
  if (process.env.SMOKE_SCREENSHOTS) {
    await page.screenshot({ path: resolve(process.env.SMOKE_SCREENSHOTS, name + '.png') })
  }
}

try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  const shop = await serve('dist')
  const admin = await serve('admin/dist')
  const desktop = await openPage(1360, 885)
  const phone = await openPage(390, 844)
  await desktop.goto(shop + '/')
  await desktop.getByText('热卖商品').first().waitFor()
  await desktop.waitForLoadState('networkidle')
  await checkPage(desktop, 'home')
  const search = desktop.getByPlaceholder('搜索商品、标签或品类').first()
  await search.fill('鸡肉')
  await search.press('Enter')
  await desktop.waitForURL(/products.*q=/)
  await desktop.getByText('冻干鸡肉小食').first().waitFor()
  await checkPage(desktop, 'search')
  await phone.goto(shop + '/')
  await phone.waitForLoadState('networkidle')
  await checkPage(phone, 'mobile')
  await phone.goto(shop + '/product/p-002')
  await phone.locator('.detail__buy-btn').click()
  await phone.getByRole('button', { name: '120g' }).click()
  await phone.getByRole('button', { name: '增加数量' }).click()
  await phone.locator('.sheet-confirm').click()
  await phone.locator('[data-test="wechat-demo-login"]').click()
  await phone.locator('.oconfirm__item').waitFor()
  await phone.reload()
  await phone.locator('.oconfirm__item').waitFor()
  await checkPage(phone, 'checkout')
  assert.equal(await phone.locator('.oconfirm__item').count(), 1)
  const cart = () => db.prepare('SELECT * FROM cart_items ORDER BY id').all()
  const before = cart()
  await phone.locator('.oconfirm__submit').click()
  await phone.locator('.odetail__status-label').waitFor()
  assert.match(await phone.locator('.odetail__item').innerText(), /120g.*2/)
  assert.deepEqual(cart(), before)
  await checkPage(phone, 'order')
  console.log('Passed storefront search and guest login through direct checkout')
  await phone.getByRole('button', { name: '取消订单' }).click()
  await phone.locator('dialog[open] .confirm__ok').click()
  await phone.locator('.odetail__status-label', { hasText: '已取消' }).waitFor()
  assert.deepEqual(cart(), before)
  await phone.goto(shop + '/cart')
  await phone.locator('.cart__remove').first().click()
  await phone.keyboard.press('Escape')
  await phone.locator('dialog[open]').waitFor({ state: 'hidden' })
  assert.deepEqual(cart(), before)
  await phone.locator('.cart__checkout').click()
  await phone.locator('.oconfirm__submit').click()
  await phone.locator('.odetail__status-label').waitFor()
  assert.equal(cart().length, before.length - 1)
  const orderId = phone.url().split('/orders/')[1].split('?')[0]
  await phone.goto(shop + '/service/s-001')
  // Today can contain only already-started slots. Select tomorrow so the
  // browser check exercises the normal booking path after the live-time rule.
  await phone.locator('.sdetail__date').nth(1).click()
  await phone.locator('.sdetail__book-btn:not([disabled])').waitFor()
  await phone.locator('.sdetail__book-btn').click()
  await phone.locator('.booking__slot').first().waitFor()
  await phone.reload()
  await phone.locator('.pet-card').first().click()
  await phone.locator('.booking__date').nth(1).click()
  await phone.locator('.booking__slot:enabled').first().click()
  await checkPage(phone, 'booking')
  await phone.locator('.booking__submit-btn').click()
  await phone.locator('.bdetail__status-label').waitFor()
  const bookingId = phone.url().split('/bookings/')[1].split('?')[0]
  const readBooking = () => db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId)
  const original = readBooking()
  await phone.getByRole('button', { name: '更改时间' }).click()
  await phone.locator('.move__days button').nth(2).click()
  await phone.locator('.move__slots button:enabled').last().click()
  await phone.getByRole('button', { name: '确认改期' }).click()
  await phone.locator('.move').waitFor({ state: 'hidden' })
  assert.notEqual(readBooking().booking_date, original.booking_date)
  assert.equal(readBooking().payable_amount, original.payable_amount)
  await phone.reload()
  const [download] = await Promise.all([
    phone.waitForEvent('download'), phone.getByText('添加到日历').click()
  ])
  assert.equal(download.suggestedFilename(), 'PetLife-' + readBooking().booking_date + '.ics')
  console.log('Passed cancellation, cart checkout, booking, rescheduling and calendar download')
  await desktop.goto(admin + '/')
  await desktop.locator('input[type=password]').fill('invalid-smoke-only')
  await desktop.getByRole('button', { name: '进入后台' }).click()
  await desktop.locator('.login-view [role=alert]').waitFor()
  await desktop.locator('input[type=password]').fill(ctx.adminKey)
  await desktop.getByRole('button', { name: '进入后台' }).click()
  await desktop.locator('[data-test=stat-orders]').waitFor()
  await checkPage(desktop, 'dashboard')
  await desktop.setViewportSize({ width: 390, height: 844 })
  await checkPage(desktop, 'dashboard-mobile')
  console.log('Passed admin login recovery and dashboard')

  for (const [resource, id, status, label] of [
    ['orders', orderId, 'pendingShipment', '订单'],
    ['bookings', bookingId, 'pendingService', '预约']
  ]) {
    await desktop.locator('[data-test=stat-' + resource + ']').click()
    const detail = desktop.locator('.operations-panel--detail')
    const filter = desktop.getByLabel(label + '状态')
    assert.equal(await filter.inputValue(), status)
    await detail.getByText('应付金额').waitFor()
    assert.equal(await desktop.locator('.operations-list-item').count(), 1)
    const record = () => db.prepare('SELECT * FROM ' + resource + ' WHERE id = ?').get(id)
    assert.ok((await detail.innerText()).includes('¥' + record().payable_amount))
    assert.ok(!(await detail.innerText()).includes('undefined'))
    await checkPage(desktop, resource)
    await detail.getByText('取消' + label).click()
    await desktop.keyboard.press('Escape')
    await desktop.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.equal(record().status, status)
    await detail.getByText('标记完成').click()
    await desktop.locator('dialog[open] .confirm__ok').click()
    await desktop.getByText('当前没有符合条件的' + label).waitFor()
    assert.equal(record().status, 'completed')
    assert.equal(await detail.locator('button').count(), 0)
    await filter.selectOption('completed')
    await detail.getByText('已完成').waitFor()
    await desktop.locator('[data-path="/"]').click()
    await desktop.locator('[data-test=stat-' + resource + '] strong', { hasText: '0' }).waitFor()
  }
  await phone.reload()
  await phone.locator('.bdetail__status-label', { hasText: '已完成' }).waitFor()
  await phone.goto(shop + '/orders/' + orderId)
  await phone.locator('.odetail__status-label', { hasText: '已完成' }).waitFor()
  console.log('Passed admin status filters, confirmation and user-visible updates')

  await desktop.locator('[data-test=stat-soldOut]').click()
  await desktop.locator('.admin-list-page__filters input[type=checkbox]:checked').waitFor()
  await desktop.locator('.admin-list-page__filters input[type=checkbox]').uncheck()
  const find = desktop.getByLabel('搜索商品')
  await find.fill('鸡肉')
  const matching = desktop.locator('article.admin-table__row')
  const row = matching.filter({ hasText: '冻干鸡肉小食' })
  await row.waitFor()
  assert.equal(await matching.count(), 2)
  await row.getByText('删除/下架').click()
  await desktop.locator('dialog[open] .confirm__cancel').click()
  await row.getByText('编辑').click()
  await desktop.locator('.dialog-card').waitFor()
  await checkPage(desktop, 'edit-mobile')
  await desktop.locator('.dialog-card__close').first().click()
  for (const path of ['products', 'stores', 'services', 'categories', 'time-slots', 'coupons']) {
    await desktop.locator('[data-path="/' + path + '"]').click()
    await desktop.waitForURL('**/#/' + path)
    await desktop.waitForLoadState('networkidle')
    await desktop.locator('.admin-table').first().waitFor()
    await checkPage(desktop, path + '-mobile')
  }
  const campaign = '新客体验券'
  await desktop.locator('[data-test=campaign-name]').fill(campaign)
  await desktop.locator('[data-test=campaign-description]').fill('首单立减 15 元')
  await desktop.locator('[data-test=campaign-discount]').fill('15')
  await desktop.locator('[data-test=campaign-limit]').fill('1')
  await desktop.locator('[data-test=create-campaign]').click()
  const created = desktop.locator('article.coupon-row', { hasText: campaign })
  await created.waitFor()
  const issue = created.getByRole('button', { name: '发放' })
  assert.ok(await issue.isDisabled())
  await desktop.locator('[data-test=issue-user-id]').fill('u_demo_001')
  await issue.click()
  await created.getByText('已发完').waitFor()
  await phone.goto(shop + '/coupons')
  await phone.getByText(campaign, { exact: false }).first().waitFor()
  await checkPage(phone, 'wallet')
  await phone.goto(shop + '/product/p-002')
  await phone.locator('.detail__buy-btn').click()
  await phone.getByRole('button', { name: '120g' }).click()
  await phone.locator('.sheet-confirm').click()
  await phone.locator('.oconfirm__item').waitFor()
  await phone.locator('.oconfirm__submit').click()
  await phone.locator('.odetail__status-label').waitFor()
  assert.ok((await phone.locator('body').innerText()).includes(campaign))
  const used = db.prepare('SELECT * FROM user_coupons WHERE used_order_id = ?').get(
    phone.url().split('/orders/')[1].split('?')[0])
  assert.equal(used.status, 'used')
  await desktop.reload()
  await desktop.locator('article.issued-row', { hasText: campaign }).getByText('已使用').waitFor()
  console.log('Passed campaign creation, issuance limit and storefront redemption')

  await desktop.setViewportSize({ width: 1360, height: 885 })
  await desktop.locator('[data-path="/products"]').click()
  await desktop.locator('article.admin-table__row').first().waitFor()
  await checkPage(desktop, 'products')
  await desktop.locator('[data-test=logout]').click()
  await desktop.locator('input[type=password]').waitFor()
  assert.deepEqual(issues, [])
  console.log('Passed mobile catalog navigation, product search, editor and sign out')
} finally {
  await browser?.close()
  for (const http of servers) http.close()
  db.close()
  ctx.cleanup()
}
