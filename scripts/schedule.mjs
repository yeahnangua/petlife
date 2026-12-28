import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from './local-preview.mjs'

const engine = process.env.SMOKE_BROWSER || 'chromium'
const { shop, admin, db, ctx, close } = await preview()
let browser
try {
  browser = await ({ chromium, firefox, webkit })[engine].launch(engine === 'chromium'
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {})
  const issues = []
  const staff = await browser.newPage({ reducedMotion: 'reduce' })
  const customer = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  for (const page of [staff, customer]) {
    page.setDefaultTimeout(9000)
    page.on('pageerror', error => issues.push(error.message))
  }
  await staff.goto(admin + '/schedule')
  await staff.locator('input[type=password]').fill(ctx.adminKey)
  const click = name => staff.getByRole('button', { name, exact: true }).click()
  await click('进入后台')
  await click('七天排班')
  const days = staff.locator('.weekly [data-day]')
  await days.nth(6).waitFor()
  const day = await days.nth(2).getAttribute('data-day')
  const later = await days.nth(3).getAttribute('data-day')
  await customer.goto(shop + '/openings?date=' + day + '&branch=store-1')
  const seats = customer.locator('.openings__slots button')
  await seats.first().waitFor()
  assert.equal(await seats.count(), 3)
  const pick = async () => {
    await days.nth(2).locator('.day').click()
    await days.nth(3).locator('[data-shift=t-1]').click()
    await staff.getByText('已选 4 场').waitFor()
  }
  const action = staff.getByLabel('批量操作')
  const confirm = staff.locator('dialog[open] .confirm__ok')
  const overrides = () => db.prepare("SELECT * FROM store_slot_limits WHERE store_id='store-1'").all()
  await pick()
  await action.selectOption('pause')
  assert.equal(await staff.locator('.weekly li').count(), 4)
  for (const width of [320, 390, 768, 1024, 1360]) {
    await staff.setViewportSize({ width, height: 900 })
    assert.ok(await staff.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.SMOKE_SCREENSHOTS && [390, 1360].includes(width)) {
      await staff.screenshot({ animations: 'disabled', path: resolve(process.env.SMOKE_SCREENSHOTS, 'week-' + width + '.png') })
    }
  }
  await click('核对调整')
  await staff.locator('dialog[open] .confirm__cancel').click()
  assert.equal(overrides().length, 0)
  await click('核对调整')
  // A second operator edits just the last shift after review but before save.
  db.prepare("INSERT INTO store_slot_limits VALUES('store-1',?,'t-1',5)").run(later)
  await confirm.click()
  await staff.getByText(/本批未保存/).waitFor()
  assert.equal(overrides().length, 1)
  assert.equal(overrides()[0].capacity, 5)
  await click('重新读取日程')
  await staff.getByText('已选 0 场').waitFor()
  await pick()
  await action.selectOption('pause')
  await click('核对调整')
  await confirm.click()
  await staff.getByText(/已更新 4 个时段/).waitFor()
  assert.equal(overrides().filter(row => row.capacity === 0).length, 4)
  await customer.getByRole('button', { name: '刷新余量' }).click()
  await customer.getByText('所选条件下暂无空位').waitFor()
  assert.equal(await seats.count(), 0)
  await customer.getByRole('button', { name: /下一个可约日/ }).click()
  await customer.waitForURL(new RegExp('date=' + later))
  assert.equal(await seats.count(), 2)
  await staff.setViewportSize({ width: 390, height: 844 })
  await pick()
  await action.selectOption('restore')
  await click('核对调整')
  await confirm.click()
  await staff.getByText('已选 0 场').waitFor()
  assert.equal(overrides().length, 0)
  await customer.getByRole('button', { name: '刷新余量' }).click()
  await seats.nth(2).waitFor()
  await staff.getByLabel('查看门店').selectOption('store-2')
  await days.nth(3).locator('[data-shift=t-1]').click()
  await action.selectOption('change')
  await staff.locator('.weekly input').fill('9')
  await click('核对调整')
  await confirm.click()
  await staff.getByText(/已更新 1 个时段/).waitFor()
  assert.equal(overrides().length, 0)
  await customer.getByRole('button', { name: '刷新余量' }).click()
  await customer.getByRole('button', { name: '刷新余量' }).waitFor()
  await customer.getByLabel('筛选门店').selectOption('store-2')
  await seats.filter({ hasText: '余 9 位' }).waitFor()
  assert.deepEqual(issues, [])
  console.log(engine, 'passed weekly capacity review, concurrent edits, pause, next opening, restore and branch isolation')
} finally {
  await browser?.close()
  close()
}
