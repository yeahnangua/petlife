import { AppError } from '../utils/appError.js'
import { reportWindow } from '../utils/reportWindow.js'
import { scheduledAt, getStoreDateTime } from '../utils/storeTime.js'

// Only list fields appear here. Addresses, notes, phones and line item details
// belong to the selected record, not the entire queue.
const orders = {
  table: 'orders',
  columns: `order_no, receiver_name_snapshot,
    (SELECT store_name FROM order_pickups WHERE order_id=orders.id) AS pickup_store,
    (SELECT COALESCE(SUM(quantity), 0) FROM order_items WHERE order_id=orders.id) AS item_count`,
  search: ['order_no', 'receiver_name_snapshot', 'carrier', 'tracking_no',
    '(SELECT store_name FROM order_pickups WHERE order_id=orders.id)'],
  product: 'EXISTS(SELECT 1 FROM order_items WHERE order_id=orders.id AND instr(lower(product_title_snapshot), lower(@q)) > 0)'
}
const bookings = {
  table: 'bookings',
  columns: 'booking_no, pet_name_snapshot, booking_date, start_snapshot, time_slot_label_snapshot',
  search: ['booking_no', 'store_name_snapshot', 'pet_name_snapshot', 'service_title_snapshot',
    "booking_date || ' ' || COALESCE(NULLIF(start_snapshot, ''), time_slot_label_snapshot)"]
}

function positive(value, max) {
  if (!/^[1-9]\d*$/.test(String(value)) || Number(value) > max || Array.isArray(value)) {
    throw new AppError(400, 40000, '分页参数无效')
  }
  return Number(value)
}

export function operationPage(db, kind, query) {
  const config = kind === 'orders' ? orders : bookings
  const size = positive(query.pageSize ?? 20, 100)
  const requested = positive(query.page ?? 1, 10000000)
  const { status = '', q = '' } = query
  if (typeof status !== 'string' || status.length > 40 || typeof q !== 'string' || q.length > 80) {
    throw new AppError(400, 40000, '筛选条件无效')
  }
  const params = {}
  const clauses = []
  if (query.created !== undefined) {
    const range = reportWindow(query.created, 1, getStoreDateTime().date)
    params.first = range.first
    params.next = range.next
    clauses.push('created_at >= @first AND created_at < @next')
  }
  if (query.delivery !== undefined) {
    if (kind !== 'orders' || !['pickup', 'shipping'].includes(query.delivery)) {
      throw new AppError(400, 40000, '请选择配送或自提')
    }
    const pickup = 'EXISTS(SELECT 1 FROM order_pickups p WHERE p.order_id=orders.id)'
    clauses.push(query.delivery === 'pickup' ? pickup : 'NOT ' + pickup)
  }
  if (status) {
    params.status = status
    clauses.push('status = @status')
  }
  if (q.trim()) {
    params.q = q.trim()
    const fields = config.search.map(column => 'instr(lower(' + column + '), lower(@q)) > 0')
    if (config.product) fields.push(config.product)
    clauses.push('(' + fields.join(' OR ') + ')')
  }
  const from = ' FROM ' + config.table + (clauses.length ? ' WHERE ' + clauses.join(' AND ') : '')
  return db.transaction(() => {
    const total = db.prepare('SELECT COUNT(*) AS total' + from).get(params).total
    const totalPages = Math.ceil(total / size)
    const page = Math.min(requested, totalPages || 1)
    const rows = db.prepare('SELECT id, status, status_label, ' + config.columns + from +
      ' ORDER BY created_at DESC, id DESC LIMIT @size OFFSET @offset')
      .all({ ...params, size, offset: (page - 1) * size })
    const list = kind === 'orders' ? rows : rows.map(row => ({ ...row, scheduled_at: scheduledAt(row) }))
    return { list, pagination: { page, pageSize: size, total, totalPages } }
  })()
}
