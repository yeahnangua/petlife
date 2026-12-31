import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from './local-preview.mjs'

const engine = process.env.SMOKE_BROWSER || 'chromium'
const { shop, admin, db, ctx, close } = await preview()
const issues = []
const output = process.env.RETURN_SCREENSHOTS
const stock = () => db.prepare("SELECT stock FROM products WHERE id='p-001'").get().stock
const button = (page, name) => page.getByRole('button', { name, exact: true })
const text = (page, value) => page.getByText(value, { exact: true }).first().waitFor()
let browser

async function open(base, path, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(9000)
  page.on('pageerror', failure => issues.push(failure.message))
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort())
  await page.goto(base + path)
  return page
}

async function capture(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  if (output) await page.screenshot({ path: resolve(output, name + '.png'), fullPage: true })
}

async function confirm(page, name) {
  await button(page, '核对处理信息').click()
  await button(page, name).click()
  await text(page, '进度已更新')
}

try {
  browser = await ({ chromium, firefox, webkit })[engine].launch(engine === 'chromium'
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
  const initial = stock()
  const owner = await open(shop, '/orders/order_001', 390)
  await owner.locator('[data-test=wechat-demo-login]').click()
  await owner.getByRole('link', { name: '申请退货' }).click()
  await owner.getByLabel('退货原因').selectOption({ label: '规格不合适' })
  await owner.getByLabel('补充说明').fill('未拆封，想换小包装。')
  await capture(owner, 'return-apply')
  await button(owner, '核对申请').click()
  await button(owner, '返回修改').click()
  assert.equal(await owner.getByLabel('补充说明').inputValue(), '未拆封，想换小包装。')
  await button(owner, '核对申请').click()
  await button(owner, '提交申请').click()
  await text(owner, '待审核')
  const link = owner.url()
  const desk = await open(admin, '/login', 1360)
  await desk.locator('input[type=password]').fill(ctx.adminKey)
  await button(desk, '进入后台').click()
  await desk.locator('[data-test=stat-returns]').click()
  await desk.locator('.ticket').click()
  await desk.getByLabel('交回地址').fill('请将未拆封商品带到门店前台。')
  await capture(desk, 'return-review')
  await confirm(desk, '同意退货')
  await owner.goto(shop + '/')
  await owner.getByRole('link', { name: /1 笔退货待交回/ }).click()
  await text(owner, '待交回')
  await owner.goto(shop + '/inbox')
  await owner.getByRole('button', { name: /退货申请已通过/ }).click()
  await text(owner, '请将未拆封商品带到门店前台。')
  await owner.getByLabel('快递公司').fill('今日已交回门店前台')
  await capture(owner, 'return-approved')
  await confirm(owner, '登记交回')
  await button(desk, '刷新进度').click()
  await text(desk, '今日已交回门店前台')
  await desk.getByLabel('可重新入库件数').fill('1')
  await desk.getByLabel('验收结果').fill('商品完好，款项将由门店单独核对。')
  await capture(desk, 'return-intake')
  await confirm(desk, '确认验收')
  await text(desk, '已重新入库 1 件')
  assert.equal(stock(), initial + 1)
  await owner.setViewportSize({ width: 320, height: 760 })
  await owner.goto(shop + '/returns')
  await owner.locator('.ticket').click()
  await text(owner, '商家完成验收')
  assert.equal(owner.url(), link)
  await capture(owner, 'return-finished')
  await owner.getByRole('link', { name: /查看可退件数/ }).click()
  await text(owner, '该商品已全部退回')
  await owner.goto(shop + '/profile')
  await owner.getByRole('button', { name: '我的退货' }).click()
  await text(owner, '已验收')
  assert.deepEqual(issues, [])
  console.log(engine, 'passed return request, review, private inbox link, handoff, receipt and stock verification')
} finally {
  await browser?.close()
  close()
}
