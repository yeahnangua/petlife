import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { createRateLimiter } from '../src/middleware/rateLimit.js'
import { createApp } from '../src/app.js'
import { createTestContext } from './helpers/createTestContext.js'

describe('request rate limits', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length) cleanups.pop()()
  })

  it('slows repeated administrator login attempts and returns retry metadata', async () => {
    const ctx = createTestContext()
    cleanups.push(() => ctx.cleanup())
    const app = createApp({ ...ctx, adminKey: 'private-test-key' })
    cleanups.push(() => app.locals.db.close())
    const attempts = []
    for (let i = 0; i < 13; i++) {
      attempts.push(await request(app).post('/api/admin/session').set('x-admin-key', 'wrong-key'))
    }
    expect(attempts.slice(0, 12).every(response => response.status === 401)).toBe(true)
    const limited = attempts.at(-1)
    expect(limited.status).toBe(429)
    expect(limited.headers['ratelimit-limit']).toBe('12')
    expect(limited.headers['ratelimit-remaining']).toBe('0')
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0)
    expect(limited.body).toMatchObject({ code: 42900, data: { retry_after: Number(limited.headers['retry-after']) } })
    expect(limited.headers['ratelimit-reset']).toBe(limited.headers['retry-after'])
    const logout = await request(app).delete('/api/admin/session')
    expect(logout.status).toBe(401)
    expect(logout.headers['ratelimit-limit']).toBeUndefined()
  })

  it('keeps normal public reads outside expensive endpoint limits', async () => {
    const ctx = createTestContext()
    cleanups.push(() => ctx.cleanup())
    const app = createApp({ ...ctx, demoLoginEnabled: true })
    cleanups.push(() => app.locals.db.close())
    const response = await request(app).get('/api/public/categories')
    expect(response.status).toBe(200)
    expect(response.headers['ratelimit-limit']).toBeUndefined()
    for (const path of ['options', 'session']) {
      expect((await request(app).get('/api/auth/' + path)).headers['ratelimit-limit']).toBeUndefined()
    }
    expect((await request(app).post('/api/auth/logout')).headers['ratelimit-limit']).toBeUndefined()
  })

  it('bounds stored identities, preserves existing budgets and releases them on expiry', () => {
    let time = 0
    const limit = createRateLimiter({ max: 1, capacity: 1, windowMs: 2000, clock: () => time })
    function submit(ip) {
      let status = 200
      limit({ ip }, { set() {} }, error => { if (error) status = error.statusCode })
      return status
    }
    expect(submit('first')).toBe(200)
    expect(submit('overflow')).toBe(200)
    expect(submit('another')).toBe(429)
    time = 1999
    expect(submit('first')).toBe(429)
    time = 2000
    expect(submit('another')).toBe(200)
    expect(submit('overflow')).toBe(200)
  })
})
