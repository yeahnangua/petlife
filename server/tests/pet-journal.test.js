import { afterEach, beforeEach, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { createTestContext } from './helpers/createTestContext.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { getStoreDateTime } from '../src/utils/storeTime.js'
import { getJournal, recordWeight, archiveUserPet } from '../src/services/profileService.js'

let ctx, app, db, auth, id, path
const day = n => getStoreDateTime(new Date(Date.now() + n * 86400000)).date
const get = route => request(app).get(route).set(auth)
const put = (route, data) => request(app).put(route).set(auth).send(data)
beforeEach(() => {
  ctx = createTestContext()
  app = createApp({ ...ctx, demoLoginEnabled: true })
  db = app.locals.db
  auth = createDemoUserAuthHeader(db)
  id = db.prepare('SELECT pet_id FROM bookings LIMIT 1').get().pet_id
  path = '/api/user/pets/' + id
})
afterEach(() => { db.close(); ctx.cleanup() })

it('does not lose booking history or allow archive during a pending appointment', async () => {
  const archive = (archived, revision) => put(path + '/archive', { archived, revision })
  const { visits } = (await get(path + '/journal').expect(200)).body.data
  expect(visits).toHaveLength(1)
  await request(app).delete(path).set(auth).expect(409)
  db.prepare("UPDATE bookings SET status='pendingService' WHERE pet_id=?").run(id)
  await archive(true, 0).expect(409)
  db.prepare("UPDATE bookings SET status='completed' WHERE pet_id=?").run(id)
  await archive(true, 0).expect(200)
  expect((await get('/api/user/pets')).body.data.list.some(item => item.id === id)).toBe(false)
  expect((await get('/api/user/pets?archived=1')).body.data.list.map(item => item.id)).toEqual([id])
  await get(path + '/journal').expect(404)
  await put(path + '/weight', { weight: 1, date: day(0) }).expect(404)
  await archive(false, 0).expect(409)
  await archive(false, 1).expect(200)
  expect((await get(path + '/journal')).body.data.visits).toEqual(visits)
})

it('keeps journals private and scoped to the owner', async () => {
  await request(app).get(path + '/journal').expect(401)
  expect(() => getJournal(db, 'other', id)).toThrow()
  expect(() => recordWeight(db, 'other', id, { weight: 7, date: day(0) })).toThrow()
  expect(() => archiveUserPet(db, 'other', id, { archived: true })).toThrow()
  expect((await get(path + '/journal')).body.data.weights).toEqual([])
})

it('keeps old undated weights and prevents stale edits, invalid dates and silent replacements', async () => {
  const weight = body => put(path + '/weight', body)
  const pet = (await get('/api/user/pets')).body.data.list.find(item => item.id === id)
  await weight({ date: day(1), weight: 2 }).expect(400)
  await weight({ date: '2000-01-01', weight: 2 }).expect(400)
  await weight({ date: day(0), weight: -2 }).expect(400)
  const past = await weight({ date: day(-2), weight: 2, revision: 0 }).expect(200)
  expect(past.body.data.item.weight).toBe(pet.weight)
  await weight({ date: day(-2), weight: 3, revision: 1 }).expect(409)
  await weight({ date: day(0), weight: 4, revision: 0 }).expect(409)
  await weight({ date: day(0), weight: 4, revision: 1 }).expect(200)
  await put(path, pet).expect(409)
  await weight({ date: day(0), weight: 5, revision: 2, previous: 4 }).expect(200)
  const latest = await weight({ date: day(-1), weight: 2.5, revision: 3 }).expect(200)
  expect(latest.body.data.item.weight).toBe(5)
  expect(latest.body.data.journal.weights.map(row => row.weight)).toEqual([5, 2.5, 2])
})

it('records only real weight changes, pages consistently and cascades deletion', async () => {
  const [pet] = (await get('/api/user/pets')).body.data.list
  const create = birthday => request(app).post('/api/user/pets').set(auth).send({ ...pet, birthday })
  await create(day(1)).expect(400)
  const created = (await create('').expect(201)).body.data.item
  const route = '/api/user/pets/' + created.id
  await put(route, { ...created, weight: 4.1 }).expect(200)
  for (let n = 1; n <= 12; n++) await put(route + '/weight', { weight: 4, date: day(-n), revision: n }).expect(200)
  const first = (await get(route + '/journal')).body.data
  expect(first.weights).toHaveLength(12)
  expect(first.weights[0].weight).toBe(4.1)
  expect(first.hasMore).toBe(true)
  const next = (await get(route + '/journal?before=' + first.weights.at(-1).measured_on)).body.data
  expect(next.weights).toEqual([{ measured_on: day(-12), weight: 4 }])
  expect(next.hasMore).toBe(false)
  await request(app).delete(route).set(auth).send({ revision: 0 }).expect(409)
  await request(app).delete(route).set(auth).send({ revision: first.revision }).expect(200)
  expect(db.prepare('SELECT COUNT(*) AS n FROM pet_weights WHERE pet_id=?').get(created.id).n).toBe(0)
})
