import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { createTestContext } from './helpers/createTestContext.js'

let ctx, app
beforeEach(() => {
  ctx = createTestContext()
  app = createApp({ ...ctx, nodeEnv: 'development', demoLoginEnabled: true })
})
afterEach(() => {
  vi.restoreAllMocks()
  app.locals.db.close()
  ctx.cleanup()
})
const path = '/api/admin/session'
const dashboard = '/api/admin/dashboard'
async function open(cookie) {
  const login = request(app).post(path).set('x-admin-key', ctx.adminKey)
  if (cookie) login.set('Cookie', cookie)
  const response = await login.expect(200).expect('Cache-Control', 'no-store')
  expect(response.headers['set-cookie'][0]).toMatch(/Path=\/api\/admin;.*HttpOnly; SameSite=Strict/)
  expect(JSON.stringify(response.body)).not.toContain(ctx.adminKey)
  return {
    Cookie: response.headers['set-cookie'][0].split(';')[0],
    'x-petlife-session': response.body.data.marker
  }
}

it('requires the paired header and cookie, isolates logins and revokes on logout', async () => {
  await request(app).post(path).expect(401)
  const a = await open()
  const b = await open()
  expect(a.Cookie).not.toBe(b.Cookie)
  await request(app).get(dashboard).set('Cookie', a.Cookie).expect(401)
  await request(app).get(dashboard).set('x-petlife-session', a['x-petlife-session']).expect(401)
  await request(app).get(dashboard).set({ ...a, Cookie: b.Cookie }).expect(401)
  await request(app).get(dashboard).set(a).set('x-admin-key', 'wrong').expect(401)
  await request(app).delete(path).set('Cookie', a.Cookie).expect(401)
  await request(app).get(dashboard).set(a).expect(200)
  await request(app).delete(path).set(a).expect(200).expect('Set-Cookie', /Expires=Thu, 01 Jan 1970/)
  await request(app).get(dashboard).set(a).expect(401)
  await request(app).get(dashboard).set(b).expect(200)
})

it('renews on login, enforces both idle and absolute expiry, and keeps direct callers compatible', async () => {
  const t = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(t)
  const first = await open()
  const next = await open(first.Cookie)
  await request(app).get(dashboard).set(first).expect(401)
  const inactive = await open()
  for (let step = 1; step <= 15; step++) {
    clock.mockReturnValue(t + step * 1800000)
    await request(app).get(dashboard).set(next).expect(200)
    if (step === 2) await request(app).get(dashboard).set(inactive).expect(401)
  }
  clock.mockReturnValue(t + 8 * 3600000)
  await request(app).get(dashboard).set(next).expect(401)
  await request(app).get(dashboard).set('x-admin-key', ctx.adminKey).expect(200)
})

it('requires secure cookies in production even behind an HTTP proxy', async () => {
  const api = createApp({ ...ctx, nodeEnv: 'production', database: app.locals.db })
  await request(api).post(path).set('x-admin-key', ctx.adminKey).expect(200).expect('Set-Cookie', /; Secure;/)
})

it('does not log raw invalid JSON or treat it as an internal error', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  await request(app).post(path).type('json').send('{"private":').expect(400)
  expect(log).not.toHaveBeenCalled()
})
