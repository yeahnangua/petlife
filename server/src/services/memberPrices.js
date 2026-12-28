import { AppError } from '../utils/appError.js'
import { parsePagination, formatPagination } from '../utils/pagination.js'

function priceOf(db, id) {
  const item = db.prepare('SELECT amount FROM published_prices WHERE id=?').get(id)
  if (!item) throw new AppError(404, 40400, '商品暂未上架')
  return item.amount
}

export function priceHistory(db, id) {
  return db.transaction(() => {
    const amount = priceOf(db, id)
    const list = db.prepare(`SELECT amount, observed_at FROM member_prices
      WHERE product_id=? ORDER BY id DESC LIMIT 20`).all(id)
    return { amount, list }
  })()
}

export function priceTargets(db, user) {
  return { list: db.prepare(`SELECT p.id,p.title,p.cover_url,w.target,
    q.amount, q.available, q.id IS NOT NULL AS visible
    FROM price_watches w JOIN products p ON p.id=w.product_id
    LEFT JOIN published_prices q ON q.id=p.id WHERE w.user_id=?
    ORDER BY w.updated_at DESC, w.product_id`).all(user) }
}

export function priceTarget(db, user, id) {
  return db.prepare('SELECT target FROM price_watches WHERE user_id=? AND product_id=?').get(user, id)
    ?? { target: null }
}

export function savePriceTarget(db, user, id, target) {
  if (!Number.isSafeInteger(target) || target < 1) throw new AppError(400, 40000, '目标价须为正整数')
  return db.transaction(() => {
    if (target >= priceOf(db, id)) throw new AppError(409, 40900, '目标价须低于最新会员价，请刷新后重试')
    db.prepare(`INSERT INTO price_watches(user_id, product_id, target) VALUES(?,?,?)
      ON CONFLICT(product_id,user_id) DO UPDATE SET target=excluded.target, updated_at=CURRENT_TIMESTAMP`)
      .run(user, id, target)
    return { target }
  }).immediate()
}

export function removePriceTarget(db, user, id) {
  db.prepare('DELETE FROM price_watches WHERE user_id=? AND product_id=?').run(user, id)
  return { target: null }
}

// Staff see aggregate demand only. Never return private targets or account details.
export function markdownCatalog(db, query) {
  const { q = '', watched = '0' } = query
  if (typeof q !== 'string' || q.length > 100 || !['0', '1'].includes(watched)) {
    throw new AppError(400, 40000, '请核对搜索条件')
  }
  const { page, pageSize, limit, offset } = parsePagination(query)
  const from = `FROM published_prices a JOIN products p ON p.id=a.id JOIN categories c ON c.id=p.category_id
    WHERE a.amount>1 AND a.available AND instr(lower(p.title || ' ' || c.name || ' ' || p.id), lower(@q))>0
    ${watched === '1' ? 'AND EXISTS (SELECT 1 FROM price_watches WHERE product_id=p.id)' : ''}`
  return db.transaction(() => {
    const total = db.prepare('SELECT COUNT(*) ' + from).pluck().get({ q: q.trim() })
    const list = db.prepare(`SELECT p.id,p.title,p.cover_url,p.revision,p.stock,p.member_price,
      c.name AS category, (SELECT COUNT(*) FROM price_watches WHERE product_id=p.id) AS waiting
      ${from} ORDER BY waiting DESC, p.id LIMIT @limit OFFSET @offset`).all({ q: q.trim(), limit, offset })
    return { list, pagination: formatPagination(page, pageSize, total) }
  })()
}

export function markdown(db, items, publish) {
  if (!Array.isArray(items) || !items.length || items.length > 50 ||
    items.some(i => !i || typeof i.id !== 'string' || !i.id || !Number.isSafeInteger(i.revision) || i.revision < 0 ||
      !Number.isSafeInteger(i.amount) || i.amount < 1) || new Set(items.map(i => i.id)).size !== items.length) {
    throw new AppError(400, 40000, '每批可调整 1 至 50 款不同商品，会员价须为正整数')
  }
  const run = db.transaction(() => {
    const get = db.prepare(`SELECT p.id,p.title,p.revision,p.member_price,
      (SELECT COUNT(*) FROM price_watches WHERE product_id=p.id AND target>=?) AS notifications
      FROM products p JOIN published_prices a ON a.id=p.id WHERE p.id=? AND a.available`)
    const list = items.map(({ id, revision, amount }) => {
      const row = get.get(amount, id)
      if (!row || row.revision !== revision) {
        throw new AppError(409, 40901, '商品或库存已变化，整批未调价。请移除变动项后重新核对。', { id })
      }
      if (amount >= row.member_price) throw new AppError(400, 40000, '新价格必须低于当前会员价')
      return { ...row, amount }
    })
    if (publish) {
      const update = db.prepare(`UPDATE products SET member_price=?, revision=revision+1,
        updated_at=CURRENT_TIMESTAMP WHERE id=?`)
      for (const item of list) update.run(item.amount, item.id)
    }
    return { list, notifications: list.reduce((sum, row) => sum + row.notifications, 0) }
  })
  return publish ? run.immediate() : run()
}
