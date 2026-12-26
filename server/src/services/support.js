import { AppError } from '../utils/appError.js'
import { requireEnum } from '../utils/validators.js'

const states = ['waiting', 'answered', 'closed']
const topics = ['配送问题', '商品问题', '退换咨询', '预约安排', '服务反馈', '其他']
const notFound = () => new AppError(404, 40400, '没有找到该订单或预约')
const conflict = () => new AppError(409, 40900, '会话已更新，请刷新并核对新消息')
const pageSize = 12

function positive(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,8}$/.test(value)) {
    throw new AppError(400, 40000, '页码无效')
  }
  return Number(value)
}

export function supportList(db, actor, { status = 'all', page = '1', q = '' }) {
  requireEnum(status, ['all', ...states], 'status')
  if (typeof q !== 'string' || q.length > 80) throw new AppError(400, 40000, '请检查单号')
  const params = {}
  const filters = []
  if (!actor.staff) {
    filters.push('t.user_id=@user')
    params.user = actor.user
  }
  if (q.trim()) {
    filters.push('instr(lower(COALESCE(o.order_no,b.booking_no)), lower(@number))>0')
    params.number = q.trim()
  }
  const from = ` FROM support_threads t LEFT JOIN orders o ON o.id=t.order_id
    LEFT JOIN bookings b ON b.id=t.booking_id
    WHERE ${filters.join(' AND ') || '1'}`
  const counts = { waiting: 0, answered: 0, closed: 0, all: 0 }
  for (const row of db.prepare('SELECT t.status, COUNT(*) AS n' + from + ' GROUP BY t.status').all(params)) {
    counts[row.status] = row.n
    counts.all += row.n
  }
  const pages = Math.max(1, Math.ceil(counts[status] / pageSize))
  const current = Math.min(positive(page), pages)
  if (status !== 'all') params.status = status
  const list = db.prepare(`SELECT t.topic, t.status, t.updated_at,
      CASE WHEN t.order_id IS NULL THEN 'booking' ELSE 'order' END AS kind,
      COALESCE(t.order_id,t.booking_id) AS source, COALESCE(o.order_no,b.booking_no) AS number
    ${from} ${status === 'all' ? '' : ' AND t.status=@status'}
    ORDER BY t.updated_at DESC, t.id DESC LIMIT @limit OFFSET @offset`)
    .all({ ...params, limit: pageSize, offset: (current - 1) * pageSize })
  return { list, counts, page: current, pages }
}

function lookup(db, actor, kind, id) {
  requireEnum(kind, ['order', 'booking'], 'kind')
  const source = db.prepare(`SELECT user_id, ${kind}_no AS number, status_label
    FROM ${kind}s WHERE id=?`).get(id)
  if (!source || (!actor.staff && source.user_id !== actor.user)) throw notFound()
  const thread = db.prepare(`SELECT id, topic, status, revision FROM support_threads
    WHERE ${kind}_id=? AND user_id=?`).get(id, source.user_id)
  if (actor.staff && !thread) throw notFound()
  return { source, thread }
}

export function supportDetail(db, actor, kind, id, before) {
  const { source, thread } = lookup(db, actor, kind, id)
  const cursor = before === undefined ? (thread?.revision || 0) + 1 : positive(before)
  const rows = thread ? db.prepare(`SELECT author, seq, content, action, created_at FROM support_messages
    WHERE thread_id=? AND seq<? ORDER BY seq DESC LIMIT 31`).all(thread.id, cursor) : []
  return {
    number: source.number, status_label: source.status_label,
    status: thread?.status || 'new', topic: thread?.topic || '', revision: thread?.revision || 0,
    messages: rows.slice(0, 30).reverse(), more: rows.length > 30
  }
}

// Only the customer can create, resolve or reopen a conversation. Every
// transition appends one entry, and old submissions cannot overwrite a reply.
export function updateSupport(db, actor, kind, id, body = {}) {
  return db.transaction(() => {
    const { thread } = lookup(db, actor, kind, id)
    if (body.revision !== (thread?.revision || 0)) throw conflict()
    const action = requireEnum(body.action, ['message', 'close', 'reopen'], 'action')
    const closed = thread?.status === 'closed'
    if ((actor.staff && action !== 'message') || (!thread && action === 'close') ||
        (closed !== (action === 'reopen'))) throw conflict()
    const content = action === 'close' ? '' : body.content
    if (action !== 'close' && (typeof content !== 'string' || !content.trim() || content.length > 500)) {
      throw new AppError(400, 40000, '请输入 1 至 500 个字符')
    }
    let threadId = thread?.id
    if (!thread) {
      const topic = requireEnum(body.topic, topics, 'topic')
      threadId = db.prepare(`INSERT INTO support_threads(user_id, ${kind}_id, topic, status)
        VALUES(?, ?, ?, 'waiting')`).run(actor.user, id, topic).lastInsertRowid
    }
    const status = action === 'close' ? 'closed' : actor.staff ? 'answered' : 'waiting'
    db.prepare(`UPDATE support_threads SET status=?, revision=revision+1, updated_at=CURRENT_TIMESTAMP
      WHERE id=?`).run(status, threadId)
    db.prepare(`INSERT INTO support_messages(thread_id, seq, author, action, content)
      VALUES(?, ?, ?, ?, ?)`).run(threadId, body.revision + 1, actor.staff ? 'staff' : 'customer', action, content.trim())
    return supportDetail(db, actor, kind, id)
  }).immediate()
}
