import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from './local-preview.mjs'

const engine = process.env.SMOKE_BROWSER || 'chromium'
const { shop, admin, ctx, db, close } = await preview()
const browser = await ({ chromium, firefox, webkit })[engine].launch(
  engine === 'chromium' ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}
)
const errors = []

function stamp(date) { return date.toISOString().slice(0, 19).replace('T', ' ') }
function tokenFor(userId) {
  const token = randomBytes(24).toString('base64url')
  const at = new Date()
  const expires = new Date(at.getTime() + 30 * 86400000)
  db.prepare(`INSERT INTO user_sessions(id, user_id, token, provider, provider_subject, expires_at, created_at, updated_at)
    VALUES (?, ?, ?, 'wechat', ?, ?, ?, ?)`)
    .run('session_wait_' + randomUUID().slice(0, 8), userId, token, 'waitlist-e2e-' + userId, stamp(expires), stamp(at), stamp(at))
  return token
}
function addCustomer(id) {
  const at = '2026-01-01 00:00:00'
  db.prepare(`INSERT INTO users(id, nickname, phone, avatar_url, member_level, points, created_at, updated_at)
    VALUES (?, ?, '13800000001', '/images/avatars/member.svg', 'PetLife 普通会员', 0, ?, ?)`)
    .run(id, '候补用户' + id.slice(-2), at, at)
  db.prepare(`INSERT INTO pets(id, user_id, name, type, breed, gender, birthday, weight, neutered,
      allergies_json, preferences_json, avatar_url, color, created_at, updated_at)
    VALUES (?, ?, '团子', 'cat', '中华田园猫', 'male', '2022-01-01', 4.5, 0, '[]', '[]',
      '/images/avatars/cat.svg', '#D97757', ?, ?)`).run('pet_' + id, id, at, at)
}

async function session(width, token) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  page.setDefaultTimeout(10000)
  page.on('pageerror', error => errors.push(error.message))
  if (token) {
    await page.addInitScript(value => localStorage.setItem('petlife.mobile.token', value), token)
  }
  return page
}

try {
  const day = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
  db.prepare("UPDATE time_slots SET capacity=2, is_enabled=1 WHERE id='t-2'").run()
  db.prepare("INSERT INTO store_slot_limits(store_id, booking_date, time_slot_id, capacity) VALUES ('store-1', ?, 't-2', 2)")
    .run(day)
  addCustomer('u_wait_fill')
  const at = '2026-01-01 00:00:00'
  const slot = db.prepare("SELECT * FROM time_slots WHERE id='t-2'").get()
  const store = db.prepare("SELECT * FROM stores WHERE id='store-1'").get()
  for (const n of [1, 2]) {
    db.prepare(`INSERT INTO bookings(id, booking_no, user_id, pet_id, pet_name_snapshot, pet_type_snapshot,
        service_id, service_title_snapshot, service_cover_snapshot, service_price_snapshot,
        store_id, store_name_snapshot, time_slot_id, time_slot_label_snapshot, start_snapshot, duration_snapshot,
        booking_date, status, status_label, contact_phone, note, created_at, updated_at)
      VALUES (?, ?, 'u_wait_fill', 'pet_u_wait_fill', '团子', 'cat', 's-001', '基础洗护 · 标准套餐',
        '/images/services/bath.svg', 108, 'store-1', ?, 't-2', ?, ?, 60, ?, 'pendingService', '待服务',
        '13800000001', '', ?, ?)`)
      .run('booking_wait_fill_' + n, 'BKW' + n + Date.now(), store.name, slot.label, slot.start_time, day, at, at)
  }

  addCustomer('u_wait_a')
  addCustomer('u_wait_b')
  const tokenA = tokenFor('u_wait_a')
  const tokenB = tokenFor('u_wait_b')

  const first = await session(390, tokenA)
  const second = await session(390, tokenB)
  await first.goto(shop + '/service/s-001?store=store-1&date=' + day)
  await first.locator('.sdetail__slot').first().waitFor()
  const fullSlot = first.locator('.sdetail__slot-cell').filter({ hasText: '11:30' })
  await fullSlot.getByText(/已约满/).waitFor()
  await fullSlot.getByRole('link', { name: '候补' }).click()
  await first.waitForURL('**/#/booking/confirm?*')
  await first.locator('.booking__target').filter({ hasText: '已约满' }).waitFor()
  await first.getByRole('button', { name: /11:30.*登记候补/ }).click()
  await first.getByText(/已加入候补/).waitFor()
  await first.getByRole('button', { name: /候补第 1 位/ }).click()
  await first.getByRole('alertdialog').getByRole('button', { name: '返回' }).click()

  await second.goto(shop + '/booking/confirm?service=s-001&store=store-1&date=' + day + '&slot=t-2&start=11:30')
  await second.getByRole('button', { name: /11:30.*登记候补/ }).click()
  await second.getByText(/已加入候补/).waitFor()

  const counter = await session(1280)
  await counter.goto(admin + '/login')
  await counter.locator('input[type=password]').fill(ctx.adminKey)
  await counter.getByRole('button', { name: '进入后台' }).click()
  await counter.waitForURL('**/#/')
  const staffClick = name => counter.getByRole('button', { name, exact: true }).click()
  const confirm = counter.locator('dialog[open] .confirm__ok')
  const demand = counter.locator('.demand')
  await demand.getByText('排队 2').waitFor()
  await counter.setViewportSize({ width: 320, height: 900 })
  assert.ok(await counter.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await demand.getByTitle(day + ' · 排队 2 · 保留 0').click()
  await counter.locator('[data-slot=t-2]').getByText(/候补 2 人/).waitFor()
  await counter.goBack()
  await demand.getByRole('link', { name: '可按需加 2 位' }).click()
  const shifts = counter.locator('[data-day="' + day + '"]')
  await shifts.locator('[data-shift=t-1]').click()
  await shifts.locator('[data-shift=t-2]').click()
  await counter.locator('.weekly input').fill('4')
  await staffClick('核对调整')
  await counter.locator('dialog').getByText(/新增保留 2 位/).waitFor()

  // The queue changes twice during review and returns to its original size.
  await second.getByRole('button', { name: /候补第 2 位/ }).click()
  await second.getByRole('alertdialog').getByRole('button', { name: '确认退出' }).click()
  await second.getByText('已取消候补').waitFor()
  await second.getByRole('button', { name: /11:30.*登记候补/ }).click()
  await second.getByText(/已加入候补/).waitFor()
  await confirm.click()
  await counter.getByText(/本批未保存/).waitFor()
  assert.deepEqual(db.prepare('SELECT capacity FROM store_slot_limits WHERE booking_date=?').all(day), [{ capacity: 2 }])
  const notices = () => db.prepare("SELECT user_id FROM inbox WHERE event='waitlist.offered' ORDER BY id").pluck().all()
  assert.deepEqual(notices(), [])
  await staffClick('重新读取日程')
  await staffClick('选中 1 场按需加位')
  const previewRow = counter.locator('.weekly li')
  await previewRow.getByText('总额 2 → 3').waitFor()
  for (const label of ['新增保留 1', '仍排队 1', '公开余量 0']) await previewRow.getByText(label).waitFor()
  for (const width of [320, 390, 768, 1024, 1360]) {
    await counter.setViewportSize({ width, height: 900 })
    assert.ok(await counter.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await staffClick('核对调整')
  await counter.locator('dialog').getByText(/公开余量 0 → 0，新增保留 1 位，仍排队 1 位/).waitFor()
  await confirm.click()
  await shifts.locator('[data-shift=t-2]').getByText(/保留 1 · 候补 1/).waitFor()
  assert.deepEqual(notices(), ['u_wait_a'])
  const visitor = await session(390)
  await visitor.goto(shop + '/service/s-001?store=store-1&date=' + day)
  const publicSlot = visitor.locator('.sdetail__slot-cell').filter({ hasText: '11:30' })
  await publicSlot.getByText('已约满 · 1 人候补').waitFor()
  await first.goto(shop + '/')
  const reminder = first.getByRole('navigation', { name: '需要你处理' })
  await reminder.getByRole('timer').waitFor()
  await reminder.getByRole('link', { name: /候补名额已保留/ }).click()
  await first.getByText('为你保留的名额').waitFor()
  await first.getByText('候补成功').waitFor()
  const offerA = await first.locator('.waitlist__countdown').innerText()
  assert.match(offerA, /\d\d:\d\d/)
  await second.goto(shop + '/waitlist')
  await second.locator('.waitlist__rank').first().waitFor()
  assert.equal(await second.locator('.waitlist__rank').first().innerText(), '第 1 位')

  db.prepare("UPDATE booking_waitlist SET expires_at='2000-01-01 00:00:00' WHERE user_id='u_wait_a'").run()
  await first.reload()
  await first.getByText('最近记录').waitFor()
  await second.reload()
  await second.getByText('为你保留的名额').waitFor()
  await second.getByText('候补成功').waitFor()

  assert.deepEqual(notices(), ['u_wait_a', 'u_wait_b'])
  await counter.goto(admin + '/')
  await demand.getByTitle(day + ' · 排队 0 · 保留 1').click()
  await counter.getByText(/候补保留 1/).first().waitFor()
  const shift = counter.locator('[data-slot=t-2]')
  await shift.getByRole('button', { name: '调整' }).click()
  await shift.getByRole('button', { name: '暂停预约' }).click()
  await counter.locator('dialog').getByText(/1 个候补保留名额/).waitFor()
  await confirm.click()
  await shift.getByText('暂停预约', { exact: true }).waitFor()
  await visitor.reload()
  await publicSlot.getByText('暂停预约').waitFor()
  assert.equal(await publicSlot.getByRole('link').count(), 0)
  await second.reload()
  await second.getByText(/你的名额仍有效/).waitFor()

  await second.getByRole('link', { name: '去完成预约' }).click()
  await second.waitForURL('**/#/booking/confirm?*')
  await second.locator('.booking__slot:enabled').getByText('候补名额已保留').waitFor()
  await second.locator('.booking__date--active').getByText('已保留').waitFor()
  await second.locator('.pet-card__choose').first().click()
  if (!(await second.getByLabel('联系电话').inputValue())) await second.getByLabel('联系电话').fill('13800000001')
  await second.locator('.booking__submit-btn:enabled').waitFor()
  await second.locator('.booking__submit-btn').click()
  await second.waitForURL(/\/#\/bookings\/[^/?]+/)
  await second.getByText('待服务').first().waitFor()

  const booked = db.prepare("SELECT status, booking_id FROM booking_waitlist WHERE user_id='u_wait_b' ORDER BY id DESC").get()
  assert.equal(booked.status, 'booked')
  assert.ok(booked.booking_id)
  const used = db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE store_id='store-1' AND booking_date=? AND time_slot_id='t-2' AND status!='cancelled'").get(day).n
  assert.equal(used, 3)
  await staffClick('刷新')
  await shift.getByText(/已约 3/).waitFor()
  await shift.getByRole('button', { name: '调整' }).click()
  await shift.getByLabel('总名额').fill('4')
  await staffClick('保存名额')
  await counter.locator('dialog').getByText(/公开余量 0 → 1，新增保留 0 位/).waitFor()
  await confirm.click()
  await shift.getByText('余 1').waitFor()
  await visitor.reload()
  await publicSlot.getByText('余 1').waitFor()

  // Rejoin the full shift, then switch to an actual public opening without losing
  // the queue until the customer explicitly opts out and the new booking succeeds.
  await shift.getByRole('button', { name: '调整' }).click()
  await shift.getByLabel('总名额').fill('3')
  await staffClick('保存名额')
  await confirm.click()
  await shift.getByText('已约满').waitFor()
  await first.goto(shop + '/booking/confirm?service=s-001&store=store-1&date=' + day + '&slot=t-2&start=11:30&join=1')
  await first.getByRole('button', { name: /11:30.*登记候补/ }).click()
  await first.getByRole('link', { name: /查看我的候补/ }).click()
  await first.getByRole('button', { name: '同店其他时段' }).click()
  const nearby = first.getByRole('region', { name: '同店可约时段' })
  const closest = nearby.getByRole('link').first()
  await closest.getByText('10:00').waitFor()
  assert.equal(await nearby.getByRole('link').count(), 3)
  await closest.click()
  await first.locator('.booking__slot--active').filter({ hasText: '10:00' }).waitFor()
  const withdraw = first.getByRole('checkbox', { name: /预约成功后，退出.*11:30/ })
  assert.equal(await withdraw.isChecked(), false)
  assert.notEqual(await withdraw.evaluate(input => getComputedStyle(input).appearance), 'none')
  await withdraw.check()
  await first.locator('.booking__slot').filter({ hasText: '14:30' }).click()
  assert.equal(await withdraw.isChecked(), false)
  await first.locator('.booking__slot').filter({ hasText: '10:00' }).click()
  await withdraw.check()
  await first.locator('.pet-card__choose').first().click()
  const original = () => db.prepare("SELECT status FROM booking_waitlist WHERE user_id='u_wait_a' ORDER BY id DESC").pluck().get()
  assert.equal(original(), 'waiting')
  await first.locator('.booking__submit-btn:enabled').click()
  await first.waitForURL(/\/#\/bookings\/[^/?]+/)
  assert.equal(original(), 'cancelled')
  assert.deepEqual(db.prepare("SELECT booking_date, time_slot_id FROM bookings WHERE user_id='u_wait_a'").all(),
    [{ booking_date: day, time_slot_id: 't-1' }])
  await staffClick('刷新')
  await counter.locator('[data-slot=t-1]').getByText('余 2').waitFor()

  // A full destination can be queued from a visit without releasing its seat.
  const readVisit = () => db.prepare(
    "SELECT id, booking_date, time_slot_id, payable_amount, status FROM bookings WHERE user_id='u_wait_a'"
  ).get()
  const prior = readVisit()
  await first.getByRole('button', { name: '更改时间' }).click()
  const move = first.getByRole('dialog', { name: '更改预约时间' })
  await move.getByRole('button', { name: /11:30.*可候补/ }).click()
  await move.getByRole('button', { name: '登记候补' }).click()
  await move.getByText(/已加入候补，当前第 1 位/).waitFor()
  assert.equal(original(), 'waiting')
  assert.deepEqual(readVisit(), prior)
  await move.getByRole('button', { name: /11:30.*候补第 1 位/ }).waitFor()
  assert.ok(await move.getByRole('button', { name: /当前预约/ }).isDisabled())
  await move.getByRole('link', { name: '查看我的候补' }).click()
  await first.getByText('第 1 位', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log(engine, 'passed stale queue rollback, weekly demand, expiry handoff, paused holds, public availability and alternate booking')
} finally {
  await browser.close()
  close()
}
