import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { createTestContext } from './helpers/createTestContext.js'
import { changePlan, getCalendar } from '../src/services/petCare.js'
import { deleteUserPet } from '../src/services/profileService.js'
import { migrate } from '../src/db/migrate.js'

describe('private pet calendar', () => {
  let ctx, app, db, auth
  const route = '/api/user/care'
  const send = (payload, action = '', method = 'post') => request(app)[method](route + action).set(auth).send(payload)
  const load = (query = {}) => request(app).get(route).query(query).set(auth)
  const plan = { request_id: 'a'.repeat(32), pet_id: 'pet_002', due_on: '2028-02-29', every_days: 7, kind: 'play', title: '  玩飞盘  ' }
  const id = '/care_' + plan.request_id

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2028-02-28T16:01:00Z'))
    ctx = createTestContext()
    app = createApp({ ...ctx, demoLoginEnabled: true })
    db = app.locals.db
    auth = createDemoUserAuthHeader(db)
  })
  afterEach(() => { vi.useRealTimers(); db.close(); ctx.cleanup() })

  it('retries creates, respects store midnight and schedules from actual completion', async () => {
    await send(plan).expect(200)
    const retry = (await send(plan).expect(200)).body.data
    expect(retry).toMatchObject({ today: '2028-02-29', plans: [{ title: '玩飞盘', revision: 0 }] })
    expect(retry.pets[0]).not.toHaveProperty('allergies_json')
    await send({ ...plan, title: '另一个计划' }).expect(409)
    vi.setSystemTime(new Date('2028-03-01T16:01:00Z'))
    const summary = (await request(app).get('/api/user/profile').set(auth)).body.data.profile.care
    expect(summary).toMatchObject({ overdue: 1, today: 0, next: null })
    const completed = (await send({ revision: 0 }, id + '/complete').expect(200)).body.data
    expect(completed).toMatchObject({ plans: [{ due_on: '2028-03-09', revision: 1 }],
      done: [{ undoable: 1, title: '玩飞盘', done_on: '2028-03-02', due_on: '2028-02-29' }] })
    expect((await load({ month: '2028-02' })).body.data.done).toEqual([])
    await send({ revision: 0 }, id + '/complete').expect(409)
    await send({ revision: 1 }, id + '/complete').expect(400)
    await send({ ...plan, revision: 1, due_on: '2028-03-02' }, id, 'put').expect(400)
    const back = (await send({ revision: 1 }, id + '/undo').expect(200)).body.data
    expect(back).toMatchObject({ done: [], plans: [{ due_on: '2028-02-29', revision: 2 }] })
    await send({ revision: 2 }, id + '/undo').expect(409)
    const tomorrow = (await send({ revision: 2 }, id + '/postpone').expect(200)).body.data
    expect(tomorrow.plans[0].due_on).toBe('2028-03-03')
    await send({ revision: 3 }, id + '/postpone').expect(400)
  })

  it('retains snapshots and completed one-offs, rejects stale undo and deletes explicitly', async () => {
    await send(plan).expect(200)
    await send({ revision: 0 }, id + '/complete').expect(200)
    const edited = (await send({ ...plan, revision: 1, title: '跑步', due_on: '2028-03-03', every_days: 0 }, id, 'put').expect(200)).body.data
    expect(edited.month).toBe('2028-03')
    expect((await load()).body.data.done[0]).toMatchObject({ title: '玩飞盘', undoable: 0 })
    await send({ revision: 1 }, id + '/undo').expect(409)
    await send({ revision: 2 }, id + '/undo').expect(409)
    vi.setSystemTime(new Date('2028-03-03T01:00:00Z'))
    await send({ revision: 2 }, id + '/complete').expect(200)
    migrate(db)
    const history = query => request(app).get(route + '/history').set(auth).query(query)
    expect((await history({})).body.data.days).toEqual([
      { done_on: '2028-03-03', count: 1, title: '跑步' },
      { done_on: '2028-02-29', count: 1, title: '玩飞盘' }
    ])
    expect((await history({ pet: 'pet_001' })).body.data.days).toEqual([])
    expect((await history({ before: '2028-03-02' })).body.data.days.length).toBe(1)
    await history({ before: '2028-02-30' }).expect(400)
    expect((await load()).body.data).toMatchObject({ plans: [], done: [{ title: '跑步', next: null }] })
    await send({ revision: 3 }, id + '/complete').expect(409)
    await send({ revision: 3 }, id + '/undo').expect(200)
    await send({ revision: 3 }, id, 'delete').expect(409)
    await send({ revision: 4 }, id, 'delete').expect(200)
    expect(db.prepare('SELECT COUNT(*) FROM care_completions').pluck().get()).toBe(0)
  })

  it('limits data to active owned pets and does not silently discard care history during pet deletion', async () => {
    await request(app).get(route).expect(401)
    await send(plan).expect(200)
    expect(getCalendar(db, 'other')).toMatchObject({ plans: [], pets: [], visits: [] })
    expect(() => changePlan(db, 'other', id.slice(1), 'delete', { revision: 0 })).toThrow('计划不存在')
    expect(() => changePlan(db, 'other', null, 'create', plan)).toThrow('在用的宠物')
    expect(() => deleteUserPet(db, 'u_demo_001', plan.pet_id, 0)).toThrow('照护计划')
    const archive = '/api/user/pets/' + plan.pet_id + '/archive'
    await request(app).put(archive).set(auth).send({ archived: true, revision: 0 }).expect(200)
    expect((await load()).body.data.plans).toEqual([])
    await send({ revision: 0 }, id + '/complete').expect(404)
    await send(plan).expect(400)
    await request(app).put(archive).set(auth).send({ archived: false, revision: 1 }).expect(200)
    expect((await load()).body.data.plans.length).toBe(1)
  })

  it('follows booking changes and restricts replenishment links to fulfilled items', async () => {
    const line = 'order_item_001'
    expect((await load({ line, month: '2026-04' })).body.data).toMatchObject({
      visits: [{ id: 'booking_001', status: 'completed' }], source: { id: line }
    })
    expect(getCalendar(db, 'other', { line }).source).toBeNull()
    db.exec("UPDATE bookings SET status='pendingService', booking_date='2028-05-12'")
    expect((await load()).body.data.visits[0]).toMatchObject({ due_on: '2028-05-12', time: '11:30' })
    db.exec("UPDATE bookings SET status='cancelled'")
    expect((await load()).body.data.visits).toEqual([])
    const restock = { ...plan, kind: 'restock', order_item_id: line }
    await send({ ...restock, order_item_id: 'unknown' }).expect(400)
    db.exec("UPDATE orders SET status='pendingReceipt'")
    await send(restock).expect(400)
    db.exec("UPDATE orders SET status='completed'")
    expect((await send(restock).expect(200)).body.data.plans[0].product_id).toBe('p-001')
    db.exec("UPDATE products SET status='inactive' WHERE id='p-001'")
    expect((await load()).body.data.plans[0].product_id).toBeNull()
  })

  it('saves a measurement and its opted-in checkmarks together or rolls them all back', async () => {
    await send({ ...plan, kind: 'weigh' }).expect(200)
    const measure = (complete, pet = plan.pet_id) => request(app)
      .put('/api/user/pets/' + pet + '/weight').set(auth)
      .send({ weight: 5.4, date: plan.due_on, revision: 0, complete })
    const done = { id: id.slice(1), revision: 0 }
    await measure([done], 'pet_001').expect(409)
    await measure([done, done]).expect(409)
    await measure([{ ...done, revision: 2 }]).expect(409)
    expect(db.prepare('SELECT * FROM pet_weights WHERE measured_on=?').all(plan.due_on)).toHaveLength(0)
    expect((await load()).body.data.done).toEqual([])
    const response = await measure([done]).expect(200)
    expect(response.body.data.journal).toMatchObject({ weightPlans: [], weights: [{ weight: 5.4 }] })
    expect((await load()).body.data.done[0]).toMatchObject({ kind: 'weigh', undoable: 1 })
  })

  it('rejects malformed dates, intervals and stale writes', async () => {
    for (const bad of [{ due_on: '2028-02-30' }, { due_on: '2028-02-28' }, { due_on: '2210-04-01' },
      { every_days: 0.5 }, { every_days: -1 }, { every_days: 366 }, { every_days: '2' },
      { request_id: null }, { title: '' }, { title: 'a'.repeat(61) }, { kind: 'admin' }]) {
      await send({ ...plan, ...bad }).expect(400)
    }
    await load({ month: '2028-13' }).expect(400)
    await send(plan).expect(200)
    await send({ ...plan, pet_id: 'pet_001', revision: 0 }, id, 'put').expect(400)
    await send({}, id + '/complete').expect(409)
    await send({ revision: 0, month: [] }, id, 'delete').expect(400)
    expect((await load()).body.data.plans.length).toBe(1)
  })
})
