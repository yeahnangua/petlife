import { AppError } from '../utils/appError.js'
import { requireDateString } from '../utils/validators.js'
import { bookingStart, getStoreDateTime } from '../utils/storeTime.js'
import { findPetById } from '../repositories/petRepository.js'

function invalid(message) { throw new AppError(400, 40000, message) }
function conflict() { throw new AppError(409, 40900, '计划已变动，请刷新日历再试') }
function plusDays(date, days) {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10)
}

function sourceItem(db, user, id) {
  if (typeof id !== 'string') return null
  return db.prepare(`
    SELECT i.id, i.product_title_snapshot AS title, i.spec_label_snapshot AS spec,
           i.product_cover_snapshot AS cover
    FROM order_items i JOIN orders o ON o.id=i.order_id
    WHERE o.user_id=? AND o.status='completed' AND i.id=?
  `).get(user, id) ?? null
}

export function careSummary(db, user) {
  const today = getStoreDateTime().date
  return db.prepare(`
    SELECT COUNT(*) FILTER (WHERE c.due_on < ?) AS overdue,
           COUNT(*) FILTER (WHERE c.due_on = ?) AS today,
           MIN(c.due_on) FILTER (WHERE c.due_on > ?) AS next
    FROM care_plans c JOIN pets p ON p.id=c.pet_id
    WHERE p.user_id=? AND p.archived=0 AND c.due_on IS NOT NULL
  `).get(today, today, today, user)
}

export function careHistory(db, user, { pet, before } = {}) {
  if (before !== undefined) requireDateString(before, '截止日期')
  if (pet !== undefined && typeof pet !== 'string') invalid('请选择宠物')
  const days = db.prepare(`
    SELECT d.done_on, COUNT(*) AS count, MIN(d.title) AS title
    FROM care_plans c JOIN pets p ON p.id=c.pet_id JOIN care_completions d ON d.plan_id=c.id
    WHERE p.user_id=@user AND p.archived=0 AND (@pet IS NULL OR p.id=@pet) AND d.done_on < @before
    GROUP BY d.done_on ORDER BY d.done_on DESC LIMIT 13
  `).all({ user, pet: pet || null, before: before || '9999-12-31' })
  return { days: days.slice(0, 12), more: days.length > 12 }
}

// Load all outstanding items, but bound the growing activity history to one
// calendar month. Booking changes come from the original source of truth.
export function getCalendar(db, user, { month, line } = {}, today = getStoreDateTime().date) {
  month ??= today.slice(0, 7)
  if (typeof month !== 'string' || !/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(month)) invalid('请选择有效月份')
  const pets = db.prepare(`
    SELECT id, name, type, avatar_url, birthday FROM pets
    WHERE user_id=? AND archived=0 ORDER BY created_at DESC, id DESC
  `).all(user)
  const plans = db.prepare(`
    SELECT c.*, i.product_title_snapshot AS product, i.spec_label_snapshot AS spec,
           CASE WHEN a.status='active' THEN i.product_id END AS product_id
    FROM care_plans c JOIN pets p ON p.id=c.pet_id
    LEFT JOIN order_items i ON i.id=c.order_item_id LEFT JOIN products a ON a.id=i.product_id
    WHERE p.user_id=? AND p.archived=0 AND c.due_on IS NOT NULL
    ORDER BY c.due_on, c.rowid
  `).all(user)
  const done = db.prepare(`
    SELECT d.*, c.pet_id, c.revision=d.revision AS undoable, c.due_on AS next
    FROM care_plans c JOIN pets p ON p.id=c.pet_id JOIN care_completions d ON d.plan_id=c.id
    WHERE p.user_id=? AND p.archived=0 AND d.done_on BETWEEN ? AND ?
    ORDER BY d.done_on DESC, d.rowid DESC
  `).all(user, month + '-01', month + '-31')
  const visits = db.prepare(`
    SELECT b.id, b.pet_id, b.booking_date AS due_on, b.service_title_snapshot AS title,
           b.store_name_snapshot AS store, b.status, b.start_snapshot, b.time_slot_label_snapshot
    FROM bookings b JOIN pets p ON p.id=b.pet_id AND p.user_id=b.user_id
    WHERE b.user_id=? AND p.archived=0 AND (b.status='pendingService' OR
      (b.status='completed' AND b.booking_date BETWEEN ? AND ?))
    ORDER BY b.booking_date, b.start_snapshot, b.id
  `).all(user, month + '-01', month + '-31').map(row => ({ ...row, time: bookingStart(row) || row.time_slot_label_snapshot }))
  return { today, month, pets, plans, done, visits, source: sourceItem(db, user, line) }
}

function fields(db, user, body, pet, today, prior) {
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title || title.length > 60 || /[\u0000-\u001f]/.test(title)) invalid('请填写 1 至 60 字的计划名称')
  const { kind, due_on, every_days } = body
  if (!['groom', 'weigh', 'play', 'restock', 'other'].includes(kind)) invalid('请选择计划类型')
  if (!Number.isInteger(every_days) || every_days < 0 || every_days > 365) invalid('重复间隔应为 1 至 365 天，单次填 0')
  requireDateString(due_on, '计划日期')
  if (due_on < '1900-01-01' || due_on < pet.birthday || due_on > plusDays(today, 3653)) invalid('计划日期须在宠物出生后、未来十年内')
  if (prior && due_on !== prior.due_on && due_on < today) invalid('修改后请选择今天或以后的日期')
  const order_item_id = kind === 'restock' ? body.order_item_id ?? null : null
  if (order_item_id !== null && !sourceItem(db, user, order_item_id)) invalid('仅可关联自己已完成订单中的商品')
  return { pet_id: pet.id, title, kind, due_on, every_days, order_item_id }
}

function create(db, user, body, today) {
  if (typeof body.request_id !== 'string' || !/^[a-f0-9]{32}$/.test(body.request_id)) invalid('请重新打开新建计划')
  const id = 'care_' + body.request_id
  const pet = typeof body.pet_id === 'string' && findPetById(db, user, body.pet_id)
  if (!pet) invalid('请选择在用的宠物档案')
  const data = fields(db, user, body, pet, today)
  const prior = db.prepare('SELECT * FROM care_plans WHERE id=?').get(id)
  if (prior) {
    if (Object.keys(data).some(key => data[key] !== prior[key])) conflict()
  } else {
    if (data.due_on < today) invalid('请选择今天或以后的日期')
    db.prepare(`INSERT INTO care_plans(id,pet_id,title,kind,due_on,every_days,order_item_id)
      VALUES (@id,@pet_id,@title,@kind,@due_on,@every_days,@order_item_id)`).run({ id, ...data })
  }
  return data.due_on
}

function update(db, user, id, action, body, today) {
  const current = db.prepare(`SELECT c.* FROM care_plans c JOIN pets p ON p.id=c.pet_id
    WHERE c.id=? AND p.user_id=? AND p.archived=0`).get(id, user)
  if (!current) throw new AppError(404, 40400, '计划不存在或档案已归档')
  if (body.revision !== current.revision) conflict()
  const { due_on, every_days } = current
  if (action === 'delete') {
    db.prepare('DELETE FROM care_plans WHERE id=?').run(id)
    return null
  }
  if (action === 'undo') {
    const prior = db.prepare('SELECT due_on FROM care_completions WHERE plan_id=? AND revision=?').get(id, current.revision)
    if (!prior) conflict()
    db.prepare('DELETE FROM care_completions WHERE plan_id=? AND revision=?').run(id, current.revision)
    db.prepare('UPDATE care_plans SET due_on=?, revision=revision+1 WHERE id=?').run(prior.due_on, id)
    return prior.due_on < today ? today : prior.due_on
  }
  if (!due_on) conflict()
  if (action === 'edit') {
    if (body.pet_id !== current.pet_id) invalid('计划关联的宠物无法修改')
    const data = fields(db, user, body, findPetById(db, user, current.pet_id), today, current)
    if (db.prepare('SELECT 1 FROM care_completions WHERE plan_id=? AND done_on>=?').get(id, data.due_on)) {
      invalid('当天已经完成过这项计划，请选择以后的日期')
    }
    db.prepare(`UPDATE care_plans SET title=@title, kind=@kind, due_on=@due_on, every_days=@every_days,
      order_item_id=@order_item_id, revision=revision+1 WHERE id=@id`).run({ id, ...data })
    return data.due_on
  }
  if (due_on > today) invalid('请在计划当天或之后操作')
  if (action === 'postpone') {
    db.prepare('UPDATE care_plans SET due_on=?, revision=revision+1 WHERE id=?').run(plusDays(today, 1), id)
    return today
  }
  if (action !== 'complete') invalid('请选择操作')
  db.prepare(`INSERT INTO care_completions(plan_id,revision,title,kind,due_on,done_on)
    VALUES (?,?,?,?,?,?)`).run(id, current.revision + 1, current.title, current.kind, due_on, today)
  db.prepare('UPDATE care_plans SET due_on=?, revision=revision+1 WHERE id=?')
    .run(every_days ? plusDays(today, every_days) : null, id)
  return today
}

// Called inside the same immediate transaction as the weight measurement.
export function completeWeightPlans(db, user, petId, plans, date, today) {
  if (!Array.isArray(plans)) invalid('请选择体重计划')
  if (!plans.length) return
  if (date !== today) invalid('只有今天的测量可以同步完成计划')
  const match = db.prepare("SELECT 1 FROM care_plans WHERE id=? AND pet_id=? AND kind='weigh'")
  for (const plan of plans) {
    if (typeof plan?.id !== 'string' || !match.get(plan.id, petId)) conflict()
    update(db, user, plan.id, 'complete', plan, today)
  }
}

export function changePlan(db, user, id, action, body = {}) {
  return db.transaction(() => {
    const today = getStoreDateTime().date
    const focus = action === 'create' ? create(db, user, body, today) : update(db, user, id, action, body, today)
    const month = focus?.slice(0, 7) ?? body.month
    return { ...getCalendar(db, user, { month }, today), focus }
  }).immediate()
}
