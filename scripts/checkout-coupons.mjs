// Exercise claim and checkout against real product and appointment totals.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from './local-preview.mjs'

const engine = process.env.SMOKE_BROWSER || 'chromium'
const { shop, db, close } = await preview()
let browser
try {
  const ticket = db.prepare('SELECT * FROM coupon_campaigns').get()
  const add = db.prepare('INSERT INTO coupon_campaigns VALUES (' + Object.keys(ticket).map(key => '@' + key).join(',') + ')')
  for (const [target_type, name, amount] of [['product', '主粮补货券', 50], ['service', '到店洗护券', 68]]) {
    add.run({ ...ticket, id: target_type, name, target_type, discount_amount: amount, description: name,
      min_order_amount: 0, total_limit: 2, issued_count: 0, self_claim: 1 })
  }
  const issues = []
  browser = await ({ chromium, firefox, webkit })[engine].launch(engine === 'chromium'
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
  const phone = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 390, height: 844 } })
  phone.setDefaultTimeout(8000)
  phone.on('pageerror', reason => issues.push(reason.message))
  await phone.route('**/*', route => new URL(route.request().url()).origin === new URL(shop).origin ? route.continue() : route.abort())
  const button = name => phone.getByRole('button', { name, exact: true })
  await phone.goto(shop + '/cart')
  await phone.locator('[data-test=wechat-demo-login]').click()
  await phone.getByText('结算时可再省 ¥15').waitFor()
  assert.match(await phone.locator('.bill').innerText(), /225/)
  assert.doesNotMatch(await phone.locator('.bill').innerText(), /到店洗护券/)
  if (process.env.SMOKE_SCREENSHOTS) {
    for (const width of [1360, 390]) {
      await phone.setViewportSize({ width, height: 844 })
      await phone.evaluate(() => document.fonts.ready)
      await phone.screenshot({ path: resolve(process.env.SMOKE_SCREENSHOTS, 'cart-' + width + '.png') })
    }
  }
  await button('去结算').click()
  await phone.locator('.oconfirm__note textarea').fill('保留这段配送备注')
  const entered = phone.waitForRequest('**/coupons/product/claim')
  const resume = Promise.withResolvers()
  await phone.route('**/coupons/product/claim', async route => {
    await resume.promise
    await route.continue()
  }, { times: 1 })
  await button('领取并使用').click()
  try {
    await entered
    assert.ok(await button('提交订单').isDisabled())
  } finally {
    resume.resolve()
  }
  await phone.getByText('已领取并选用「主粮补货券」').waitFor()
  assert.match(await phone.locator('.oconfirm__bar-info').innerText(), /210/)
  assert.equal(await phone.locator('.oconfirm__note textarea').inputValue(), '保留这段配送备注')
  await phone.getByText('本次不使用优惠券').click()
  assert.match(await phone.locator('.oconfirm__bar-info').innerText(), /260/)
  await phone.getByRole('radio', { name: /主粮补货券/ }).check()
  await button('提交订单').click()
  await phone.waitForURL('**/#/orders/**')
  const saved = db.prepare("SELECT * FROM orders WHERE remark='保留这段配送备注'").get()
  assert.equal(saved.discount_amount, 50)
  assert.equal(saved.payable_amount, 210)
  await phone.goto(shop + '/booking/confirm?service=s-001')
  await phone.locator('.pet-card').first().click()
  await phone.locator('.booking__date').nth(1).click()
  await phone.locator('.booking__slot:enabled').first().click()
  await phone.locator('.booking__field textarea').fill('预约备注')
  await button('领取并使用').click()
  await phone.getByText('已领取并选用「到店洗护券」').waitFor()
  await button('提交预约').click()
  await phone.waitForURL('**/#/bookings/**')
  const booking = db.prepare("SELECT * FROM bookings WHERE note='预约备注'").get()
  assert.equal(booking.discount_amount, Math.min(booking.subtotal_amount, 68))
  const used = db.prepare("SELECT campaign_id FROM user_coupons WHERE status='used' ORDER BY campaign_id").pluck().all()
  assert.deepEqual(used, ['product', 'service'])
  assert.deepEqual(issues, [])
  console.log(engine, 'passed basket estimate, claim lock, ticket selection, retained notes and final order and booking totals')
} finally {
  await browser?.close()
  close()
}
