// Build both sites first. All requests stay on disposable loopback servers.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { chromium } from 'playwright'
import { updateSupport } from '../server/src/services/support.js'
import { applyReturn } from '../server/src/services/productReturns.js'
import { createUserBooking } from '../server/src/services/bookingService.js'
import { storeDay } from '../server/tests/helpers/dates.js'
import { preview } from './local-preview.mjs'

const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const storefront = [
  '/login', '/', '/category', '/products', '/products?minPrice=0&maxPrice=100', '/products?pet=cat&q=无谷猫粮', '/compare', '/product/p-001', '/service', '/service/s-001', '/service/s-001?gallery',
  '/search', '/collection', '/replenishment', '/replenishment?picked', '/cart', '/order/confirm', '/orders', '/orders/order_001', '/inbox', '/inbox?filter=prices', '/product/p-001?watch=price', '/product/p-008',
  '/bookings/booking_001', '/booking/confirm?service=s-001', '/openings', '/waitlist', '/profile', '/profile/edit', '/member', '/addresses',
  '/returns', '/returns/new/order_item_001',
  '/support', '/support/order/order_001', '/support/booking/booking_001', '/addresses/new', '/pets', '/care', '/care?line=order_item_001', '/coupons', '/ai-consult'
]
const operations = [
  '/login', '/', '/orders', '/bookings', '/products', '/products?ledger', '/products?editor', '/services?editor', '/products?upload', '/stores', '/services',
  '/categories', '/time-slots', '/time-slots?editor', '/time-slots?review', '/coupons', '/reviews', '/schedule', '/schedule?mode=week', '/stock-plan', '/stock-plan?receipt', '/markdowns', '/support', '/support/order/order_001'
]
const widths = [320, 390, 768, 1024, 1360]
const failures = []
const { shop, admin, ctx, db, close } = await preview({ samplePrices: true })
let browser

// axe can skip text with identical foreground and background colors.
async function checkDates(page, selector) {
  const days = page.locator(selector)
  assert.equal(await days.count(), 7)
  assert.equal(await page.locator(selector + '[aria-pressed=true]').count(), 1)
  const ratios = await days.evaluateAll(buttons => {
    function luminance(color) {
      const rgb = color.match(/[0-9.]+/g).slice(0, 3).map(c => c / 255)
      const [r, g, b] = rgb.map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
      return .2126 * r + .7152 * g + .0722 * b
    }
    return buttons.flatMap(button => {
      const bg = luminance(getComputedStyle(button).backgroundColor)
      return [...button.children].map(child => {
        const fg = luminance(getComputedStyle(child).color)
        return [child.textContent, (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05)]
      })
    })
  })
  assert.equal(ratios.length, 21)
  for (const [text, value] of ratios) assert.ok(value >= 4.5, text + ' contrast ' + value)
}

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
    assert.equal(new URL(page.url()).hash.split('?')[0], '#' + path.split('?')[0], site + path)
    await page.locator('main').first().waitFor()
    if (site === 'admin' && path === '/') await page.locator('.demand nav').waitFor()
    if (site === 'shop' && path === '/waitlist') {
      await page.getByRole('button', { name: '同店其他时段' }).click()
      await page.locator('.alternatives__slots').waitFor()
      const records = page.locator('#waitlist-records li')
      assert.equal(await records.count(), 8)
      await page.getByRole('button', { name: '展开 9 条记录' }).press('Enter')
      await records.nth(8).waitFor()
    }
    if (path.endsWith('?reschedule')) {
      await page.getByRole('button', { name: '更改时间' }).click()
      await page.locator('.move__slots .move__offer').click()
      await page.locator('.move [role=timer]').waitFor()
    }
    if (path === '/waitlist?move') {
      await page.getByRole('button', { name: '改期已有预约' }).click()
      const sheet = page.getByRole('dialog', { name: '改期已有预约' })
      const submit = sheet.getByRole('button', { name: '确认改期' })
      const choices = sheet.getByRole('group').getByRole('button')
      assert.equal(await choices.count(), 2)
      assert.ok(await submit.isDisabled())
      await choices.last().press('Space')
      assert.equal(await choices.last().getAttribute('aria-pressed'), 'true')
      assert.ok(await submit.isEnabled())
    }
    if (site === 'shop' && path === '/products') {
      const picks = page.locator('.plist .compare-toggle')
      for (let i = 0; i < 3; i++) await picks.nth(i).click()
    }
    if (path.startsWith('/products?minPrice')) {
      await page.getByRole('button', { name: '价格，已筛选' }).click()
      await page.getByRole('dialog', { name: '单件价格' }).waitFor()
    }
    if (path.endsWith('?gallery')) {
      await page.getByRole('button', { name: '查看大图' }).click()
      await page.getByRole('dialog', { name: /大图/ }).waitFor()
    }
    if (path.endsWith('?picked')) await page.getByRole('button', { name: /^选 1 件/ }).first().click()
    if (path === '/compare') await page.locator('thead th').nth(2).waitFor()
    if (path === '/schedule?mode=week') {
      await page.locator('.weekly .day').nth(1).click()
      await page.locator('.weekly details').waitFor()
    }
    if (path === '/markdowns') await page.getByRole('button', { name: '加入调价' }).first().click()
    if (path.endsWith('?receipt')) {
      await page.getByRole('button', { name: '加入清单', exact: true }).first().click()
      await page.getByRole('button', { name: '核对入库' }).click()
    }
    if (path === '/products?ledger') {
      await page.getByRole('button', { name: /调库存/ }).first().click()
      await page.getByLabel('变动类型').waitFor()
    }
    if (path.endsWith('?editor') || path.endsWith('?upload')) {
      await page.locator('article.admin-table__row').first().getByText('编辑').click()
      await page.locator('dialog.dialog-card[open]').waitFor()
      if (path.endsWith('?upload')) await page.getByText('更改图片').click()
    }
    if (path === '/time-slots?review') {
      await page.locator('article.admin-table__row').filter({ hasText: '11:30' }).getByText('编辑').click()
      await page.getByLabel('启用时段').uncheck()
      await page.getByRole('button', { name: '保存时段' }).click()
      const review = page.getByRole('alertdialog', { name: '请核对候补变更' })
      await review.getByText(/将结束 2 条候补/).waitFor()
      await review.getByText(/向 1 位顾客发送/).waitFor()
      await review.getByText('查看 2 场明细').press('Enter')
      const sessions = review.getByRole('listitem')
      await sessions.nth(1).waitFor()
      assert.ok((await sessions.first().innerText()).includes(storeDay(1) + ' 11:30'))
      assert.ok((await sessions.last().innerText()).includes(storeDay(2) + ' 11:30'))
    }
    if (path === '/pets') {
      await page.locator('.journal header').first().waitFor()
      await page.getByRole('button', { name: '记体重' }).click()
    }
    if (path.startsWith('/booking/confirm')) await page.locator('.booking__slot').first().waitFor()
    if (path.endsWith('?watch=price')) await page.getByRole('slider', { name: '逐次查看会员价' }).waitFor()
    await page.addScriptTag({ path: axePath })
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 })
      const state = await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
        return {
          width: document.documentElement.scrollWidth,
          clipping: [...document.querySelectorAll('dialog[open], .dialog-card fieldset, .admin-table, .admin-table__row, .specs, .booking__date, .booking__time, .booking__bar-info, .sheet__body, .move button, .transfer button')]
            .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className),
          broken: [...document.images].filter(img => img.complete && !img.naturalWidth).map(img => img.alt)
        }
      })
      if (state.width > width + 1 || state.broken.length || state.clipping.length) failures.push([site, path, width, state])
      if (width !== 390 && width !== 1360) continue
      if (path === '/service/s-001') await checkDates(page, '.sdetail__date')
      if (path.startsWith('/booking/confirm')) await checkDates(page, '.booking__date')
      const issues = await page.evaluate(async () => {
        const { violations } = await window.axe.run({
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
        })
        return violations.map(({ id, nodes }) => [id, nodes.map(node => node.target.join(' '))])
      })
      if (issues.length) failures.push([site, path, width, issues])
    }
    if (path === '/time-slots?review') {
      await page.getByRole('alertdialog').getByRole('button', { name: '返回' }).click()
      await page.getByRole('dialog').getByRole('button', { name: '取消' }).click()
      await page.getByRole('button', { name: '放弃修改' }).click()
    }
  }
  await page.close()
  console.log(`Checked ${paths.length} ${site} pages at ${widths.length} widths, with axe at 390px and 1360px`)
}

try {
  // A paused shift retains its queue. Audit both customer and staff views with real demand.
  const queuedDay = storeDay(2)
  db.prepare("INSERT INTO store_slot_limits VALUES('store-1', ?, 't-2', 0)").run(queuedDay)
  const addQueue = db.prepare(`INSERT INTO booking_waitlist(user_id, store_id, store_name_snapshot, booking_date,
    time_slot_id, slot_label_snapshot, start_snapshot, service_id, service_title_snapshot)
    VALUES ('u_demo_001', 'store-1', '生活馆', ?, 't-2', '11:30', '11:30', 's-001', '基础洗护')`)
  addQueue.run(queuedDay)
  for (let day = 1; day <= 9; day++) addQueue.run(storeDay(-day))
  const tomorrow = storeDay(1)
  const visit = {
    pet_id: 'pet_001', store_id: 'store-1', service_id: 's-001', booking_date: tomorrow,
    contact_phone: db.prepare("SELECT phone FROM users WHERE id='u_demo_001'").pluck().get()
  }
  const first = createUserBooking(db, 'u_demo_001', { ...visit, time_slot_id: 't-1' })
  createUserBooking(db, 'u_demo_001', { ...visit, time_slot_id: 't-3' })
  addQueue.run(tomorrow)
  storefront.push('/bookings/' + first.id + '?reschedule', '/waitlist?move')
  const ticket = applyReturn(db, 'u_demo_001', 'order_item_001', {
    reason: '商品破损', previous: 0, quantity: 1, note: '包装情况' + 'a'.repeat(180)
  })
  storefront.push('/returns/' + ticket.id)
  operations.push('/returns', '/returns/' + ticket.id)
  updateSupport(db, { user: 'u_demo_001' }, 'order', 'order_001', {
    revision: 0, action: 'message', topic: '配送问题', content: '请帮我查一下配送情况' + 'a'.repeat(200)
  })
  updateSupport(db, { staff: true }, 'order', 'order_001', {
    revision: 1, action: 'message', content: '商家已收到你的问题'
  })
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  const checks = await Promise.allSettled([audit(shop, storefront), audit(admin, operations)])
  for (const check of checks) if (check.status === 'rejected') throw check.reason
  assert.deepEqual(failures, [])
} finally {
  await browser?.close()
  close()
}
