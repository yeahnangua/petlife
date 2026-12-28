import assert from 'node:assert/strict'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from './local-preview.mjs'

const engine = process.env.SMOKE_BROWSER || 'chromium'
const { shop, admin, ctx, db, close } = await preview()
let browser
const errors = []
try {
  browser = await ({ chromium, firefox, webkit })[engine].launch(engine === 'chromium'
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
  const buyer = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const staff = await browser.newPage({ viewport: { width: 1340, height: 900 }, reducedMotion: 'reduce' })
  for (const page of [buyer, staff]) {
    page.setDefaultTimeout(9000)
    page.on('pageerror', e => errors.push(e.message))
  }
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  const sheet = buyer.getByRole('dialog', { name: '价格记录与降价提醒' })
  await buyer.goto(shop + '/product/p-001')
  await button(buyer, '价格记录与降价提醒').click()
  await sheet.getByText(/暂无调价/).waitFor()
  await button(sheet, '登录后设置降价提醒').click()
  await buyer.locator('[data-test=wechat-demo-login]').click()
  const target = sheet.getByRole('textbox')
  await target.fill('248')
  assert.equal(await button(sheet, '设置降价提醒').isDisabled(), true)
  await target.fill('225')
  await button(sheet, '设置降价提醒').click()
  await sheet.waitFor({ state: 'hidden' })
  await buyer.goto(shop + '/inbox?filter=prices')
  await buyer.getByText(/目标 ¥225/).click()
  await target.fill('220')
  await button(sheet, '更新提醒').click()
  await sheet.waitFor({ state: 'hidden' })
  await staff.goto(admin + '/markdowns')
  await staff.locator('input[type=password]').fill(ctx.adminKey)
  await button(staff, '进入后台').click()
  const add = button(staff, '加入调价')
  await add.first().waitFor()
  await staff.getByLabel('只看有人等降价').check()
  await staff.locator('.listing').filter({ hasText: '1 人等降价' }).waitFor()
  await add.first().click()
  await staff.getByRole('textbox', { name: /新会员价/ }).fill('220')
  await button(staff, '预览调价影响').click()
  await staff.getByText('预计发送 1 条站内提醒').waitFor()
  db.exec("UPDATE products SET revision=revision+1 WHERE id='p-001'")
  async function publish() {
    await button(staff, '发布新价格').click()
    await button(staff, '确认发布').click()
  }
  await publish()
  await staff.getByText(/整批未调价/).waitFor()
  await button(staff, '移除').click()
  await add.first().click()
  await staff.getByRole('textbox', { name: /新会员价/ }).fill('219')
  await button(staff, '预览调价影响').click()
  await publish()
  await staff.getByText(/已发送 1 条降价提醒/).waitFor()
  await buyer.goto(shop + '/inbox')
  await buyer.getByRole('button', { name: /已到目标价/ }).click()
  await button(buyer, '价格记录与降价提醒').click()
  await sheet.getByText(/最近 2 次记录/).waitFor()
  assert.deepEqual(await sheet.locator('li b').allTextContents(), ['¥219', '¥248'])
  await button(sheet, '设置降价提醒').click()
  await sheet.waitFor({ state: 'hidden' })
  await buyer.goto(shop + '/inbox?filter=prices')
  await button(buyer, '取消提醒').click()
  await buyer.getByText('还没有设置目标价').waitFor()
  assert.deepEqual(errors, [])
  console.log(engine, 'passed live price records, login handoff, target edits, preview, concurrent edits, publish, inbox and cancellation')
} finally {
  await browser?.close()
  close()
}
