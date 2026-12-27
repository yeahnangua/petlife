// A real customer and a separate counter session against one disposable shop.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from './local-preview.mjs'

const { shop, admin, ctx, db, close } = await preview()
const engine = process.env.SMOKE_BROWSER || 'chromium'
const errors = []
let browser
async function session(width) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  page.setDefaultTimeout(8800)
  page.on('pageerror', err => errors.push(err.message))
  await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort())
  return page
}

async function check(page, name) {
  const initial = page.viewportSize()
  if (engine === 'chromium') await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') })
  for (const width of [320, 390, 768, 1024, 1360]) {
    await page.setViewportSize({ width, height: 844 })
    const size = await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      return document.documentElement.scrollWidth
    })
    assert.ok(size <= width + 1, name + ' ' + size + ' > ' + width)
    if (name === 'pickup-checkout') {
      const total = page.locator('.oconfirm__total .price')
      assert.match(await total.innerText(), /213/)
      assert.equal(await total.evaluate(el => getComputedStyle(el).color !==
        getComputedStyle(el.closest('section')).backgroundColor), true)
      if (width >= 1024) {
        const summary = await total.boundingBox()
        const action = await page.locator('.oconfirm__submit').boundingBox()
        assert.ok(summary.y + summary.height < action.y)
      }
    }
    if (![390, 1360].includes(width)) continue
    if (engine === 'chromium') {
      const problems = await page.evaluate(async () => (await window.axe.run({
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
      })).violations.map(v => [v.id, v.nodes.map(n => n.target.join(' '))]))
      if (problems.length) errors.push([name, width, problems])
    }
    if (process.env.SMOKE_SCREENSHOTS) {
      await page.screenshot({ path: resolve(process.env.SMOKE_SCREENSHOTS, name + '-' + width + '.png') })
    }
  }
  await page.setViewportSize(initial)
}

try {
  const type = { chromium, firefox, webkit }[engine]
  browser = await type.launch(type === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
  const customer = await session(390)
  const counter = await session(1280)
  await counter.goto(admin + '/login')
  await counter.locator('input[type=password]').fill(ctx.adminKey)
  await counter.getByRole('button', { name: '进入后台' }).click()
  await counter.waitForURL('**/#/')
  await customer.goto(shop + '/login')
  await customer.locator('[data-test=wechat-demo-login]').click()
  await customer.waitForURL('**/#/')
  await customer.goto(shop + '/order/confirm')
  const toggle = customer.getByRole('button', { name: /到店自提/ })
  await customer.getByLabel('订单备注').fill('请单独包装')
  await toggle.click()
  const first = customer.locator('.branch').filter({ hasText: '静安寺' })
  await first.click()
  await customer.getByLabel('提货人').fill('小林')
  await customer.getByLabel('联系电话').fill('100' + '0'.repeat(8))
  await customer.getByRole('button', { name: '快递配送' }).click()
  assert.match(await customer.locator('.oconfirm__bar-info').innerText(), /225/)
  await toggle.click()
  assert.equal(await first.locator('input').isChecked(), true)
  assert.match(await customer.locator('.oconfirm__bar-info').innerText(), /213/)
  assert.equal(await customer.getByLabel('订单备注').inputValue(), '请单独包装')
  // A customer on an old checkout must not place an order after a pause.
  await counter.goto(admin + '/stores')
  const branch = counter.locator('article').filter({ hasText: '静安寺' })
  await branch.getByRole('button', { name: '编辑' }).click()
  await counter.getByLabel('接受到店自提').uncheck()
  await check(counter, 'store-settings')
  await counter.getByRole('button', { name: '保存门店' }).click()
  await branch.getByText('未开自提').waitFor()
  await customer.getByRole('button', { name: '提交自提订单' }).click()
  await customer.getByRole('button', { name: '刷新订单信息' }).click()
  await customer.locator('.branch').filter({ hasText: '徐汇' }).click()
  assert.equal(await first.count(), 0)
  assert.equal(await customer.getByLabel('提货人').inputValue(), '小林')
  await customer.evaluate(() => scrollTo(0, 0))
  await check(customer, 'pickup-checkout')
  await customer.getByRole('button', { name: '提交自提订单' }).click()
  await customer.getByText('待备货', { exact: true }).waitFor()
  const id = new URL(customer.url()).hash.split('?')[0].split('/').pop()
  const order = db.prepare('SELECT * FROM orders WHERE id=?').get(id)
  assert.equal(order.payable_amount, 213)
  assert.equal(order.shipping_fee, 0)
  assert.equal(order.remark, '请单独包装')
  await counter.goto(admin + '/')
  await counter.getByRole('link', { name: /待备货 1 单/ }).click()
  await counter.getByRole('button', { name: '备货完成' }).click()
  await counter.locator('dialog[open] .confirm__ok').click()
  await counter.getByText('当前没有符合条件的订单').waitFor()
  await customer.goto(shop + '/inbox')
  await customer.getByText('备货完成，凭自提码到店取货').click()
  const ticket = customer.locator('.pass .code strong')
  const code = await ticket.innerText()
  assert.match(code, /^\d{6}$/)
  await check(customer, 'pickup-pass')
  await counter.getByLabel('订单状态').selectOption('readyForPickup')
  const input = counter.getByLabel('顾客自提码')
  await input.waitFor()
  await check(counter, 'pickup-counter')
  const collect = async value => {
    await input.fill(value)
    await counter.getByRole('button', { name: '核对自提码' }).click()
    await counter.locator('dialog[open] .confirm__ok').click()
  }
  await collect(code === '000000' ? '000001' : '000000')
  await counter.getByText(/自提码不匹配/).waitFor()
  await collect(code)
  await counter.getByText('当前没有符合条件的订单').waitFor()
  await customer.getByRole('button', { name: '刷新订单' }).click()
  await customer.locator('.notice').getByText(/取货/).waitFor()
  assert.equal(await ticket.count(), 0)
  assert.equal(db.prepare('SELECT code FROM order_pickups WHERE order_id=?').get(id).code, null)
  assert.deepEqual(errors, [])
  console.log(engine, 'passed store pause, delivery switch, stale checkout, coupon, pickup alert, code retry and handoff')
} finally {
  await browser?.close()
  close()
}
