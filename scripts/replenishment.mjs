// A real login, a stale batch and a multi-product refill against an isolated database.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from './local-preview.mjs'

const engine = process.env.SMOKE_BROWSER || 'chromium'
const { shop, db, close } = await preview()
let browser
try {
  const add = db.prepare(`INSERT INTO order_items
    SELECT ?, 'order_001', id, title, cover_url, ?, ?, 1, ? FROM products WHERE id=?`)
  add.run('second', '120g', 62, 62, 'p-002')
  add.run('third', '苔绿色', 268, 268, 'p-008')
  add.run('variant', '6kg · 鸡肉', 248, 248, 'p-001')
  db.exec("UPDATE products SET stock=3 WHERE id='p-001'")
  const issues = []
  browser = await ({ chromium, firefox, webkit })[engine].launch(engine === 'chromium'
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(8000)
  page.on('pageerror', error => issues.push(error.message))
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(shop).origin ? route.continue() : route.abort())
  await page.goto(shop + '/cart')
  await page.locator('[data-test=wechat-demo-login]').click()
  await page.getByRole('link', { name: '常购清单' }).click()
  await page.getByText('缺货，查看到货提醒').waitFor()
  const button = name => page.getByRole('button', { name, exact: true })
  const chicken = button('选 1 件 鲜肉全价猫粮 3kg · 鸡肉')
  const treat = button('选 1 件 冻干鸡肉小食 120g')
  const search = page.getByLabel('搜商品或规格')
  await search.fill('鸡肉 3kg')
  await chicken.click()
  await button('增加数量').click()
  await search.fill('')
  await page.getByText('同款已选满').waitFor()
  await treat.click()
  await page.getByText('¥548', { exact: true }).waitFor()
  for (const width of [320, 365, 390, 650, 768, 881, 1360]) {
    await page.setViewportSize({ width, height: 844 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.SMOKE_SCREENSHOTS && [390, 1360].includes(width)) {
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ animations: 'disabled', path: resolve(process.env.SMOKE_SCREENSHOTS, 'refill-' + width + '.png') })
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await button('已选 3 件').click()
  assert.equal(await page.locator('.lines article').count(), 2)
  db.exec("UPDATE products SET member_price=49 WHERE id='p-002'")
  const submit = button('加入购物车')
  await submit.click()
  await page.getByText(/商品或购物车已有变化/).waitFor()
  assert.ok(await submit.isDisabled())
  assert.equal(db.prepare("SELECT quantity FROM cart_items WHERE id='ci_001'").get().quantity, 1)
  await button('刷新清单').click()
  await page.getByText('¥49', { exact: true }).waitFor()
  await chicken.click()
  await treat.click()
  await submit.click()
  await page.waitForURL('**/#/cart')
  await page.getByText('已选 3 件', { exact: true }).waitFor()
  await page.getByText('冻干鸡肉小食', { exact: true }).waitFor()
  assert.equal(db.prepare("SELECT quantity FROM cart_items WHERE id='ci_001'").get().quantity, 2)
  await button('去结算').click()
  await page.waitForURL('**/#/order/confirm')
  await page.getByText('冻干鸡肉小食', { exact: true }).waitFor()
  assert.deepEqual(issues, [])
  console.log(engine, 'passed repeat ordering, shared variant limits, price conflict recovery and basket checkout')
} finally {
  await browser?.close()
  close()
}
