import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, webkit, firefox } from 'playwright'
import { preview } from './local-preview.mjs'

const engine = process.env.SMOKE_BROWSER || 'chromium'
const { admin, shop, db, ctx, close } = await preview()
let browser
try {
  db.exec("UPDATE products SET stock=4 WHERE id='p-001'; UPDATE products SET stock=7 WHERE id='p-003'")
  const issues = []
  browser = await ({ chromium, firefox, webkit })[engine].launch(engine === 'chromium'
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
  async function open(base, path) {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(8500)
    page.on('pageerror', error => issues.push(error.message))
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort())
    await page.goto(base + path)
    if (base === admin) {
      await page.locator('input[type=password]').fill(ctx.adminKey)
      await page.getByRole('button', { name: '进入后台' }).click()
    } else {
      await page.locator('[data-test=wechat-demo-login]').click()
    }
    return page
  }

  const customer = await open(shop, '/login')
  await customer.waitForURL('**/#/')
  await customer.goto(shop + '/product/p-008')
  await customer.getByRole('button', { name: '到货提醒我' }).click()
  await customer.getByRole('button', { name: '取消到货提醒' }).waitFor()
  const first = await open(admin, '/')
  await first.getByRole('link', { name: '核对补货建议与批量入库' }).click()
  const row = (page, id) => page.locator('.records article').filter({ hasText: id })
  const click = (page, name) => page.getByRole('button', { name, exact: true }).click()
  await first.getByText('1 人订阅到货').waitFor()
  await first.getByLabel('备货天数').selectOption('7')
  await first.waitForURL('**/#/stock-plan?days=7')
  await click(row(first, 'p-008'), '加入清单')
  await first.getByLabel('搜索商品、编号或分类').fill('p-001')
  await click(first, '搜索')
  await first.getByText('搜索结果 · 建议补货').waitFor()
  await click(row(first, 'p-001'), '加入清单')
  await click(first, '重置')
  await row(first, 'p-003').waitFor()
  for (const width of [320, 390, 768, 1024, 1360]) {
    await first.setViewportSize({ width, height: 900 })
    assert.ok(await first.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.SMOKE_SCREENSHOTS && [390, 1360].includes(width)) {
      await first.evaluate(() => document.fonts.ready)
      await first.screenshot({ animations: 'disabled', path: resolve(process.env.SMOKE_SCREENSHOTS, 'inventory-' + width + '.png') })
    }
  }
  const download = first.waitForEvent('download')
  await click(first, '导出计划 CSV')
  const csv = await readFile(await (await download).path(), 'utf8')
  assert.match(csv, /便携外出包/)
  assert.match(csv, /鲜肉全价猫粮/)
  assert.equal(csv.trim().split('\r\n').length, 3)
  assert.equal(db.prepare('SELECT COUNT(*) FROM stock_movements').pluck().get(), 0)

  const second = await open(admin, '/stock-plan')
  await click(row(second, 'p-001'), '加入清单')
  await click(second, '核对入库')
  await second.getByLabel('鲜肉全价猫粮 实收件数').fill('2')
  await second.getByLabel('已核对实收数量').check()
  await click(second, '确认入库 2 件')
  await second.getByText(/已入库 1 款/).waitFor()

  await first.setViewportSize({ width: 390, height: 844 })
  await click(first, '核对入库')
  await click(first, '空白项按计划填入')
  await first.getByLabel('已核对实收数量').check()
  await click(first, '确认入库 18 件')
  await first.getByText(/p-001 已变化/).waitFor()
  assert.equal(db.prepare("SELECT stock FROM products WHERE id='p-008'").pluck().get(), 0)
  await click(first.locator('dialog .stale'), '移出')
  await first.getByLabel('便携外出包 实收件数').fill('12')
  await first.getByLabel('批次备注').fill('周一到货')
  await first.getByLabel('已核对实收数量').check()
  await click(first, '确认入库 12 件')
  await first.getByText(/已入库 1 款，共 12 件/).waitFor()
  assert.equal(db.prepare("SELECT note FROM stock_movements WHERE product_id='p-008'").pluck().get(), '周一到货')
  assert.equal(db.prepare("SELECT stock FROM products WHERE id='p-001'").pluck().get(), 6)
  await customer.goto(shop + '/inbox')
  await customer.getByText(/便携外出包/).first().waitFor()
  assert.equal(db.prepare("SELECT COUNT(*) FROM inbox WHERE event='product.restock'").pluck().get(), 1)
  assert.deepEqual(issues, [])
  console.log(engine, 'passed stock planning, export, concurrent staff receipt conflict, partial delivery and shopper notification')
} finally {
  await browser?.close()
  close()
}
