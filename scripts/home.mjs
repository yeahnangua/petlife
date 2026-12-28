import assert from 'node:assert/strict'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from './local-preview.mjs'

const { shop, db, close } = await preview()
const engine = process.env.SMOKE_BROWSER || 'chromium'
let browser
try {
  browser = await ({ chromium, firefox, webkit })[engine].launch(engine === 'chromium'
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
  const page = await browser.newPage({ viewport: { width: 1360, height: 920 }, reducedMotion: 'reduce' })
  const errors = []
  page.setDefaultTimeout(8000)
  page.on('pageerror', error => errors.push(error.message))
  const button = name => page.getByRole('button', { name, exact: true })
  await page.goto(shop + '/')
  const agenda = page.getByRole('complementary', { name: '养宠速览' })
  const opening = agenda.getByRole('link', { name: /可约/ })
  await opening.waitFor()
  for (const width of [320, 375, 430, 650, 768, 999, 1000, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 890 })
    const overflow = await page.evaluate(async () => {
      await document.fonts.ready
      const elements = document.querySelectorAll('.agenda,.campaign,.products-head,.shelves,.home__quick,.store-head__row')
      return [...elements].filter(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
        .map(el => el.className)
    })
    assert.deepEqual(overflow, [], 'layout overflow at ' + width + ': ' + overflow.join(','))
  }
  await button('狗狗').click()
  await button('百元以内').click()
  await page.locator('.product-grid .price__value').first().waitFor()
  await button('查看全部').click()
  await page.waitForURL(/products.*maxPrice=100/)
  const params = new URLSearchParams(new URL(page.url()).hash.split('?')[1])
  assert.equal(params.get('pet'), 'dog')
  assert.equal(params.get('available'), '1')
  await page.goBack()
  await button('猫咪').click()
  await button('近 7 天降价').click()
  await page.getByText('最近 7 天暂无有货的降价商品').waitFor()
  db.exec("UPDATE products SET member_price=198 WHERE id='p-001'")
  await page.reload()
  await page.getByText('已降 ¥50').waitFor()
  await button('查看全部').click()
  await page.waitForURL(/products.*drops=1/)
  await page.getByText('共 1 件').waitFor()
  await page.goBack()
  await opening.click()
  await page.waitForURL(/service\?.*slot=/)
  const query = new URLSearchParams(new URL(page.url()).hash.split('?')[1])
  await page.locator('.service-row').first().click()
  await page.locator('.sdetail__slot[aria-pressed=true]').waitFor()
  const selected = new URLSearchParams(new URL(page.url()).hash.split('?')[1])
  for (const key of ['date', 'slot', 'store']) assert.equal(selected.get(key), query.get(key))
  await page.goto(shop + '/login')
  await page.locator('[data-test=wechat-demo-login]').click()
  await agenda.getByText('照护待办').waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await agenda.getByText('照护待办').click()
  await page.waitForURL('**/#/care')
  await page.route('**/api/public/openings', r => r.abort())
  await page.goto(shop + '/')
  await page.locator('.product-card').first().waitFor()
  await agenda.getByText('按时间预约').waitFor()
  assert.deepEqual(errors, [])
  console.log(engine, 'passed home layout, budget and drops, booking handoff, care shortcut and availability fallback')
} finally {
  await browser?.close()
  close()
}
