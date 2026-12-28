import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { createDatabase } from '../src/db/index.js'
import { migrate } from '../src/db/migrate.js'
import { seed } from '../src/db/seed.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { createTestContext } from './helpers/createTestContext.js'

function createSeededApp(cleanups, overrides = {}) {
  const ctx = createTestContext()
  cleanups.push(() => ctx.cleanup())

  const db = createDatabase(ctx.dbPath)
  cleanups.push(() => db.close())

  migrate(db)
  seed(db)

  const app = createApp({
    adminKey: ctx.adminKey,
    dbPath: ctx.dbPath,
    uploadDir: ctx.uploadDir,
    database: db,
    ...overrides
  })

  return { app, ctx, authHeader: createDemoUserAuthHeader(db) }
}

describe('api cache headers', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()()
    }
  })

  it('revalidates price lists with ETags and keeps categories cacheable', async () => {
    const { app } = createSeededApp(cleanups)

    const response = await request(app).get('/api/public/products')

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('public, no-cache')
    const tag = response.headers.etag
    await request(app).get('/api/public/products').set('If-None-Match', tag).expect(304)
    app.locals.db.prepare('UPDATE products SET member_price = member_price + 1').run()
    const updated = await request(app).get('/api/public/products').set('If-None-Match', tag).expect(200)
    expect(updated.headers.etag).not.toEqual(tag)
    await request(app).get('/api/public/services').expect('Cache-Control', 'public, no-cache')
    await request(app).get('/api/public/categories').expect('Cache-Control', /max-age=300/)
  })

  it('never caches live availability', async () => {
    const { app } = createSeededApp(cleanups)

    await request(app).get('/api/public/stores').expect('Cache-Control', 'no-store')
    const response = await request(app).get('/api/public/stores/store-1/slots?date=2026-04-10&serviceId=s-001')

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe(
      'no-store'
    )
  })

  it('does not cache user, admin, auth, or write APIs', async () => {
    const { app, ctx, authHeader } = createSeededApp(cleanups, {
      aiChatClient: async () => ({
        content: '可以优先看主粮和冻干搭配。',
        model: 'test-model',
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
      })
    })

    const userResponse = await request(app).get('/api/user/profile').set(authHeader)
    const adminResponse = await request(app).get('/api/admin/categories').set('x-admin-key', ctx.adminKey)
    const authResponse = await request(app).post('/api/auth/wechat-login').send()
    const writeResponse = await request(app).post('/api/public/ai-consult').send({ message: '推荐猫粮' })

    expect(userResponse.status).toBe(200)
    expect(adminResponse.status).toBe(200)
    expect(authResponse.status).toBe(200)
    expect(writeResponse.status).toBe(200)
    expect(userResponse.headers['cache-control']).toBe('no-store')
    expect(adminResponse.headers['cache-control']).toBe('no-store')
    expect(authResponse.headers['cache-control']).toBe('no-store')
    expect(writeResponse.headers['cache-control']).toBe('no-store')
  })
})
