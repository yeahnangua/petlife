import assert from 'node:assert/strict'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from './local-preview.mjs'

const engine = process.env.SMOKE_BROWSER || 'chromium'
const { shop, db, close } = await preview()
let browser
try {
  browser = await ({ chromium, firefox, webkit })[engine].launch(engine === 'chromium'
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(9000)
  await page.goto(shop + '/products?pet=cat&available=1&sort=rating')
  const field = page.locator('.plist input[role=combobox]')
  const card = page.locator('.plist .product-card__title')
  const button = name => page.getByRole('button', { name })
  const params = () => new URLSearchParams(new URL(page.url()).hash.split('?')[1])
  const response = page.waitForResponse(res => new URL(res.url()).searchParams.get('suggest') === '1')
  await field.fill('低敏 猫粮')
  const results = (await (await response).json()).data
  assert.equal(results.list.length, 1)
  assert.equal(results.list[0].specs, undefined)
  await page.getByRole('option', { name: /鲜肉全价猫粮/ }).waitFor()
  await field.press('ArrowDown')
  await field.press('Enter')
  await page.waitForURL('**/#/product/p-001')
  await page.locator('.detail__buy-btn').waitFor()
  await page.goBack()
  await page.locator('.plist[aria-busy=false]').waitFor()
  await field.fill('无谷猫粮')
  await page.getByText(/暂无匹配商品/).waitFor()
  await field.press('Enter')
  const split = button('分开搜「无谷 猫粮」')
  await split.waitFor()
  await split.click()
  await card.filter({ hasText: '鲜肉全价猫粮' }).waitFor()
  assert.equal(params().get('pet'), 'cat')
  assert.equal(params().get('available'), '1')
  assert.equal(params().get('sort'), 'rating')
  assert.equal(params().get('q'), '无谷 猫粮')
  await page.goto(shop + '/products?pet=cat&q=猫粮&maxPrice=50')
  await button('不限价格').click()
  await card.filter({ hasText: '鲜肉全价猫粮' }).waitFor()
  assert.equal(params().has('maxPrice'), false)
  assert.equal(params().get('q'), '猫粮')
  await page.goto(shop + '/category?pet=cat&available=1&q=便携外出包')
  await button('包含暂时缺货的商品').click()
  await page.locator('.category .product-card__soldout').waitFor()
  await page.goto(shop + '/products?pet=cat')
  db.exec("UPDATE products SET title='限时试吃新品' WHERE id='p-001'")
  await field.fill('限时试吃')
  await page.getByRole('option', { name: /限时试吃新品/ }).waitFor()
  await field.press('Escape')
  await page.getByRole('listbox').waitFor({ state: 'hidden' })

  // A shorter category strip after filtering must not move the button under the pointer.
  await page.setViewportSize({ width: 768, height: 844 })
  for (const [path, list] of [['/category', 'category'], ['/products', 'product-list']]) {
    await page.goto(shop + path)
    const ready = page.locator('[data-restore-list="' + list + '"][aria-busy=false]')
    await ready.locator('.product-card').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    const drops = ready.getByRole('button', { name: '近 7 天降价', exact: true })
    const position = () => drops.evaluate(el => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight])
    const before = await position()
    await drops.click()
    await ready.getByRole('button', { name: '近 7 天降价', pressed: true }).waitFor()
    assert.deepEqual(await position(), before, path + ' price filter moved')
  }
  assert.deepEqual(errors, [])
  console.log(engine, 'passed keyboard suggestions, live edits, Chinese term splitting, budget and stock alternatives, stable filters')
} finally {
  await browser?.close()
  close()
}
