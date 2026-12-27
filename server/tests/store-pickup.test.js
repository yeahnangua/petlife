import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { migrate } from '../src/db/migrate.js'
import { getUserOrderDetail } from '../src/services/orderService.js'
import { createDemoUserAuthHeader } from './helpers/auth.js'
import { createTestContext } from './helpers/createTestContext.js'

describe('pickup at a participating store', () => {
  let ctx, db, app, auth, order, store
  const user = req => req.set(auth)
  const staff = req => req.set('x-admin-key', ctx.adminKey)
  const submit = (fields = {}) => user(request(app).post('/api/user/orders')).send({ ...order, ...fields })
  const details = id => user(request(app).get('/api/user/orders/' + id))
  const change = (id, status, fields = {}) => staff(request(app).post('/api/admin/orders/' + id + '/status'))
    .send({ status, ...fields })
  const stock = () => db.prepare("SELECT stock FROM products WHERE id='p-001'").pluck().get()

  beforeEach(async () => {
    ctx = createTestContext()
    app = createApp({ ...ctx, demoLoginEnabled: true })
    db = app.locals.db
    auth = createDemoUserAuthHeader(db)
    store = (await staff(request(app).get('/api/admin/stores'))).body.data.list.find(row => row.id === 'store-2')
    order = {
      pickup: { store_id: store.id, name: '小林', phone: '100' + ' 0000'.repeat(2) },
      request_id: 'reserve-once',
      coupon_id: 'uc_demo_001',
      confirmation: {
        store_id: store.id, store_name: store.name, address: store.address, phone: store.phone,
        business_hours: store.business_hours, shipping: 0, discount: 35, payable: 213
      }
    }
  })
  afterEach(() => { db.close(); ctx.cleanup() })

  it('reserves once without an address, notifies once and only reveals the code to the owner after preparation', async () => {
    db.exec('DELETE FROM addresses')
    const before = stock()
    const { id } = (await submit().expect(201)).body.data.order
    const retry = (await submit().expect(201)).body.data.order
    expect(retry).toMatchObject({ id, status: 'pendingPreparation', shipping_fee: 0, payable_amount: 213,
      discount_amount: 35, pickup: { store_id: store.id }, receiver_address_snapshot: '' })
    expect(retry.pickup).not.toHaveProperty('code')
    expect(stock()).toBe(before - 1)
    await change(id, 'completed', { pickup_code: '123456' }).expect(409)
    await change(id, 'pendingReceipt', { carrier: '快递', tracking_no: '123456' }).expect(409)
    expect((await change(id, 'readyForPickup').expect(200)).body.data.order.pickup).not.toHaveProperty('code')
    await change(id, 'readyForPickup').expect(200)
    migrate(db)
    const ready = await details(id).expect(200)
    expect(ready.headers['cache-control']).toContain('no-store')
    const code = ready.body.data.order.pickup.code
    expect(code).toMatch(/^\d{6}$/)
    expect(() => getUserOrderDetail(db, 'somebody-else', id)).toThrow('order not found')
    const alerts = db.prepare('SELECT event, summary FROM inbox WHERE source=?').all(id)
    expect(alerts).toEqual([{ event: 'order.readyForPickup', summary: store.name + ' · ' + retry.order_no }])
    const list = (await user(request(app).get('/api/user/orders'))).body.data.list
    expect(list.find(row => row.id === id)).not.toHaveProperty('pickup')
    const staffRow = (await staff(request(app).get('/api/admin/orders/' + id))).body.data.order
    expect(staffRow.pickup).not.toHaveProperty('code')
    const queue = (await staff(request(app).get('/api/admin/orders')).query({ page: 1, q: '徐汇', status: 'readyForPickup' })).body.data.list
    expect(queue).toMatchObject([{ id, pickup_store: store.name }])
    expect(queue[0]).not.toHaveProperty('receiver_phone_snapshot')
    const profile = (await user(request(app).get('/api/user/profile'))).body.data.profile
    expect(profile.stats.ready_for_pickup).toBe(1)
    expect(profile.ready_pickup).toEqual({ id, store: store.name, hours: store.business_hours })
    await user(request(app).post('/api/user/orders/' + id + '/receipt')).expect(409)
    await change(id, 'completed').expect(400)
    const wrong = code === '000000' ? '000001' : '000000'
    for (let n = 0; n < 5; n++) await change(id, 'completed', { pickup_code: wrong }).expect(n === 4 ? 429 : 400)
    await change(id, 'completed', { pickup_code: code }).expect(429)
    expect((await details(id)).body.data.order.status).toBe('readyForPickup')
    db.exec('UPDATE order_pickups SET retry_at=0')
    await change(id, 'completed', { pickup_code: code }).expect(200)
    await change(id, 'completed', { pickup_code: code }).expect(200)
    await change(id, 'cancelled', { expected_status: 'readyForPickup' }).expect(409)
    const final = (await details(id)).body.data.order
    expect(final.status).toBe('completed')
    expect(final.received_at).toBeTruthy()
    expect(final.pickup).not.toHaveProperty('code')
    expect(db.prepare('SELECT code FROM order_pickups').pluck().get()).toBeNull()
    expect(stock()).toBe(before - 1)
  })

  it('isolates direct pickup from the basket and rejects pickup transitions on shipped orders', async () => {
    const before = stock()
    const direct_item = { product_id: 'p-001', options: ['3kg', '鸡肉'], quantity: 1, unit_price: 248 }
    const direct = (await submit({ direct_item }).expect(201)).body.data.order
    expect(direct.status).toBe('pendingPreparation')
    expect(stock()).toBe(before - 1)
    expect(db.prepare('SELECT COUNT(*) FROM cart_items').pluck().get()).toBe(2)
    await user(request(app).post('/api/user/orders/' + direct.id + '/cancel'))
      .send({ expected_status: 'pendingPreparation' }).expect(200)
    expect(stock()).toBe(before)
    const shipped = (await user(request(app).post('/api/user/orders')).send({ address_id: 'addr_001' }).expect(201)).body.data.order
    expect(shipped.shipping_fee).toBe(12)
    await change(shipped.id, 'readyForPickup').expect(409)
  })

  it('rejects unconfirmed, changed, inactive and mixed destinations without side effects', async () => {
    const before = stock()
    await submit({ address_id: 'addr_001' }).expect(400)
    await submit({ pickup: null }).expect(400)
    await submit({ pickup: { ...order.pickup, phone: 'bad' } }).expect(400)
    await submit({ confirmation: undefined }).expect(400)
    await submit({ confirmation: { ...order.confirmation, shipping: 12 } }).expect(409)
    await submit({ confirmation: { ...order.confirmation, address: 'old' } }).expect(409)
    db.exec("UPDATE stores SET pickup_enabled=0")
    await submit().expect(409)
    db.exec("UPDATE stores SET pickup_enabled=1,status='inactive'")
    await submit().expect(409)
    expect(stock()).toBe(before)
    expect(db.prepare('SELECT count(*) FROM order_pickups').pluck().get()).toBe(0)
    expect(db.prepare('SELECT status FROM user_coupons').pluck().get()).toBe('available')
    expect(db.prepare('SELECT COUNT(*) FROM cart_items').pluck().get()).toBe(2)
  })

  it.each(['customer','staff'])('protects open orders and restores stock on a confirmed cancellation by %s', async actor => {
    const before = stock()
    const id = (await submit().expect(201)).body.data.order.id
    const update = fields => staff(request(app).put('/api/admin/stores/' + store.id)).send({ ...store, ...fields })
    const remove = () => staff(request(app).delete('/api/admin/stores/' + store.id))
    await remove().expect(409)
    await update({ status: 'inactive' }).expect(409)
    await update({ address: '新地址' }).expect(409)
    await update({ pickup_enabled: false }).expect(200)
    await update({ pickup_enabled: true }).expect(409)
    expect((await request(app).get('/api/public/stores')).body.data.list.find(s => s.id === store.id).pickup_enabled).toBeFalsy()
    await change(id, 'readyForPickup').expect(200)
    const cancel = expected_status => actor === 'staff'
      ? change(id, 'cancelled', { expected_status })
      : user(request(app).post('/api/user/orders/' + id + '/cancel')).send({ expected_status })
    await cancel('pendingPreparation').expect(409)
    await cancel('readyForPickup').expect(200)
    expect(stock()).toBe(before)
    expect(db.prepare('SELECT code FROM order_pickups').pluck().get()).toBeNull()
    await remove().expect(200)
    expect((await details(id)).body.data.order.pickup.store_name).toBe(store.name)
    expect(db.pragma('foreign_key_check')).toEqual([])
  })
})
