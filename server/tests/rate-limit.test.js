import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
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
    expect(limited.body).toMatchObject({ code: 42900 })
  })

  it('keeps normal public reads outside expensive endpoint limits', async () => {
    const ctx = createTestContext()
    cleanups.push(() => ctx.cleanup())
    const app = createApp({ ...ctx, demoLoginEnabled: true })
    const response = await request(app).get('/api/public/categories')
    expect(response.status).toBe(200)
    expect(response.headers['ratelimit-limit']).toBeUndefined()
  })
})
