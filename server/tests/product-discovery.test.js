import request from 'supertest'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { migrate } from '../src/db/migrate.js'
import { createTestContext } from './helpers/createTestContext.js'

let app, db, ctx
beforeEach(() => {
  ctx = createTestContext()
  app = createApp({ ...ctx, demoLoginEnabled: true })
  db = app.locals.db
})
afterEach(() => {
  db.close()
  ctx.cleanup()
})
const products = query => request(app).get('/api/public/products').query({ facets: '1', ...query })
  .expect(200).then(result => result.body.data)

it('offers a compact, sorted subset with no totals, specs or hidden categories', async () => {
  for (const sort of ['priceAsc', 'rating', 'popular', '']) {
    const filters = { keyword: '猫', sort, available: '1', petType: 'cat', pageSize: 5 }
    const { list } = await products(filters)
    const response = await products({ ...filters, suggest: '1' })
    expect(Object.keys(response)).toEqual(['list'])
    expect(response.list).toEqual(list.map(({ id, title, cover_url, member_price, stock_status }) =>
      ({ id, title, cover_url, member_price, stock_status })))
    expect(response.list.length).toBeLessThanOrEqual(5)
  }
  expect((await products({ suggest: '1' })).list).toEqual([])
  db.exec("UPDATE categories SET is_enabled=0 WHERE slug='food'")
  expect((await products({ suggest: '1', keyword: '猫粮' })).list).toEqual([])
})

it('backfills old items, follows edits, cascades removals and ignores JSON property names', async () => {
  db.exec('DELETE FROM product_search')
  migrate(db)
  migrate(db)
  const ids = async keyword => (await products({ keyword })).list.map(row => row.id)
  expect(await ids('三文鱼 猫粮 １.５ＫＧ')).toEqual(['p-001'])
  db.prepare('UPDATE products SET title=?,tags_json=?,specs_json=? WHERE id=?')
    .run('特别口味', '["海味"]', '[{"options":["小包装"]}]', 'p-001')
  expect(await ids('三文鱼 猫粮')).toEqual([])
  expect(await ids('特别口味 海味 小包装')).toEqual(['p-001'])
  expect(await ids('options')).toEqual([])
  db.exec("UPDATE categories SET name='每日主食' WHERE slug='food'")
  expect(await ids('每日主食 小包装')).toEqual(['p-001'])
  const sample = db.prepare("SELECT * FROM products WHERE id='p-001'").get()
  db.prepare('INSERT INTO products VALUES (' + Object.keys(sample).map(key => '@' + key).join(',') + ')')
    .run({ ...sample, id: 'temporary', title: '临时测试' })
  expect(await ids('临时测试')).toEqual(['temporary'])
  db.exec("DELETE FROM products WHERE id='temporary'")
  expect(db.prepare("SELECT * FROM product_search WHERE product_id='temporary'").get()).toBeUndefined()
})

it('returns only actionable suggestions and never changes the requested results or species', async () => {
  const response = await products({ keyword: '无谷猫粮', petType: 'cat' })
  expect(response.list).toEqual([])
  expect(response.alternatives).toEqual([{ kind: 'split', keyword: '无谷 猫粮', count: 1 }])
  expect((await products({ keyword: '猫粮', petType: 'cat', maxPrice: 30 })).alternatives)
    .toEqual([{ kind: 'price', count: 1 }])
  const dog = await products({ keyword: '猫粮', petType: 'dog', maxPrice: 30 })
  expect(dog.alternatives).toBeUndefined()
  expect((await products({ keyword: '便携外出包', available: 1 })).alternatives).toEqual([{ kind: 'stock', count: 1 }])
  expect((await products({ keyword: '猫粮', drops: 1 })).alternatives).toEqual([{ kind: 'drops', count: 1 }])
  expect((await products({ keyword: '三文鱼', categoryId: 'toy' })).alternatives)
    .toEqual([{ kind: 'category', count: 1 }])
  expect((await products({ keyword: '猫粮', page: 2 })).alternatives).toBeUndefined()
})
