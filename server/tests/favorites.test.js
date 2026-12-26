import request from 'supertest'
import { afterEach, beforeEach, describe, it, expect } from 'vitest'
import { createApp } from '../src/app.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { createTestContext } from './helpers/createTestContext.js'

describe('saved products', () => {
  let ctx, app, db, auth
  const endpoint = '/api/user/favorites'
  beforeEach(() => {
    ctx = createTestContext()
    app = createApp(ctx)
    db = app.locals.db
    auth = createDemoUserAuthHeader(db)
  })
  afterEach(() => { db.close(); ctx.cleanup() })

  it('merges favorites once, newest first, and supports idempotent removal', async () => {
    const save = ids => request(app).post(endpoint).set(auth).send({ ids })
    await request(app).get(endpoint).expect(401)
    await save(['p-001']).expect(200)
    await save(['p-003', 'p-002', 'p-001', 'p-003']).expect(200)
    expect((await request(app).get(endpoint).set(auth)).body.data.ids).toEqual(['p-003', 'p-002', 'p-001'])
    await save(['not-available']).expect(404)
    for (let i = 0; i < 2; i++) {
      const res = await request(app).delete(endpoint + '/p-002').set(auth)
      expect(res.body.data.ids).toEqual(['p-003', 'p-001'])
    }
  })

  it('limits lookup, preserves order and never shows inactive products', async () => {
    const lookup = ids => request(app).post('/api/public/products/lookup').send({ ids })
    await lookup(Array(101).fill('p-001')).expect(400)
    await lookup([null]).expect(400)
    db.prepare("UPDATE products SET status = 'inactive' WHERE id = 'p-002'").run()
    const result = await lookup(['p-003', 'p-002', 'p-001', 'p-003'])
    expect(result.body.data.list.map(item => item.id)).toEqual(['p-003', 'p-001'])
  })
})
