import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { createTestContext } from './helpers/createTestContext.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { getReplenishment, addReplenishment } from '../src/services/replenishment.js'

const endpoint = '/api/user/replenishment'
let ctx, db, app, auth
const read = async () => (await request(app).get(endpoint).set(auth).expect(200)).body.data.list
const submit = items => request(app).post(endpoint).set(auth).send({ items })
const line = (row, quantity = 1) => ({ id: row.id, quantity, confirmation: row.confirmation })
const count = () => db.prepare("SELECT quantity FROM cart_items WHERE id='ci_001'").get().quantity
function addHistory(id, product, spec, order = 'order_001') {
  db.prepare(`INSERT INTO order_items(id, order_id, product_id, product_title_snapshot, product_cover_snapshot,
    spec_label_snapshot, unit_price_snapshot, quantity, line_total)
    SELECT ?, ?, id, title, cover_url, ?, 99, 2, 198 FROM products WHERE id=?`).run(id, order, spec, product)
}

describe('purchase history and replenishment', () => {
  beforeEach(() => {
    ctx = createTestContext()
    app = createApp({ ...ctx, demoLoginEnabled: true })
    db = app.locals.db
    auth = createDemoUserAuthHeader(db)
  })
  afterEach(() => {
    db.close()
    ctx.cleanup()
  })

  it('collects completed purchases by variant, latest price and quantity without contact data', async () => {
    expect((await request(app).get(endpoint)).status).toBe(401)
    const order = db.prepare('SELECT * FROM orders').get()
    const add = db.prepare('INSERT INTO orders VALUES (' + Object.keys(order).map(key => '@' + key).join(',') + ')')
    for (const status of ['pendingShipment', 'cancelled', 'completed']) {
      add.run({ ...order, id: status, order_no: status, status, created_at: '2027-01-01 00:00:00' })
      addHistory(status, 'p-001', '3kg · 鸡肉', status)
    }
    addHistory('second', 'p-001', '3kg · 牛肉')
    const rows = await read()
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      id: 'completed', times: 2, previous_price: 99, previous_quantity: 2, remaining: 47,
      confirmation: { price: 248, in_cart: 1, cart_id: 'ci_001', selected: true }
    })
    expect(rows[1]).toMatchObject({ times: 1, remaining: 47, confirmation: { in_cart: 0 } })
    expect(JSON.stringify(rows)).not.toMatch(/phone|address|receiver|remark|user_id/)
    expect(getReplenishment(db, 'another-user').list).toEqual([])
    expect(() => addReplenishment(db, 'another-user', { items: [line(rows[0])] })).toThrow('已有变化')
  })

  it('merges once, returns the entire updated basket, and leaves stock and unrelated selections alone', async () => {
    addHistory('snack', 'p-002', '60g')
    const items = (await read()).map(row => line(row, 2))
    const result = await submit(items).expect(200)
    expect(result.body.data.summary).toEqual({ selectedCount: 5, invalidCount: 1, totalAmount: 848 })
    expect(result.body.data.list.find(item => item.id === 'ci_002')).toMatchObject({ selected: false, quantity: 1 })
    await submit(items).expect(409)
    expect(count()).toBe(3)
    expect(db.prepare("SELECT stock FROM products WHERE id='p-001'").get().stock).toBe(48)
  })

  it('rolls back the entire batch if an unchecked existing line and other flavours exceed shared stock', async () => {
    db.exec("UPDATE products SET stock=3 WHERE id='p-001'; UPDATE cart_items SET selected=0")
    addHistory('beef', 'p-001', '3kg · 牛肉')
    const rows = await read()
    const chicken = rows.find(row => row.id === 'order_item_001')
    const beef = rows.find(row => row.id === 'beef')
    expect(chicken.confirmation).toMatchObject({ in_cart: 1, selected: false })
    await submit([line(beef, 2), line(chicken)]).expect(409)
    expect(db.prepare('SELECT COUNT(*) AS n FROM cart_items').get().n).toBe(2)
    const result = await submit([line(beef), line(chicken)]).expect(200)
    expect(result.body.data.summary.selectedCount).toBe(3)
  })

  it('requires an exact live price, cart state and valid request for every line', async () => {
    const [row] = await read()
    for (const items of [null, [], [null], [line(row, -1)], [line(row, 1.1)], [line(row), line(row)], [{ id: row.id, quantity: 1 }]]) {
      await submit(items).expect(400)
    }
    await submit([{ ...line(row), confirmation: {} }]).expect(409)
    db.exec("UPDATE cart_items SET selected=0 WHERE id='ci_001'")
    await submit([line(row)]).expect(409)
    const [fresh] = await read()
    db.exec("UPDATE products SET member_price=218 WHERE id='p-001'")
    await submit([line(fresh)]).expect(409)
    expect(count()).toBe(1)
  })

  it('distinguishes changed options, withheld and retired products and never adds them', async () => {
    addHistory('retired', 'p-002', '60g')
    addHistory('sold-out', 'p-008', '苔绿色')
    db.exec("UPDATE products SET specs_json='[]' WHERE id='p-001'; UPDATE products SET status='inactive' WHERE id='p-002'")
    const rows = await read()
    expect(rows.map(row => row.state).sort()).toEqual(['changed', 'retired', 'soldOut'])
    for (const row of rows) await submit([line(row)]).expect(409)
  })
})
