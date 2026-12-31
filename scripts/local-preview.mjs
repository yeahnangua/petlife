// Shared, disposable preview. Never point a browser test at the developer's database.
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { getStoreDateTime } from '../server/src/utils/storeTime.js'
import { createApp } from '../server/src/app.js'
import { createTestContext } from '../server/tests/helpers/createTestContext.js'

const express = createRequire(new URL('../server/package.json', import.meta.url))('express')

// Opt into simulated changes for the demo, screenshots and chart audit.
// The default test fixture starts with only the initial published price.
function samplePriceHistory(db) {
  const change = db.prepare('UPDATE products SET member_price=? WHERE id=?')
  const date = db.prepare(`UPDATE member_prices SET observed_at=datetime('now', ?)
    WHERE id=(SELECT max(id) FROM member_prices WHERE product_id=?)`)
  for (const [id, amounts] of [
    ['p-001', [228, 235, 225, 242, 229, 219]],
    ['p-005', [289, 279, 285, 268]],
    ['p-007', [109, 115, 99]]
  ]) {
    date.run('-' + amounts.length + ' days', id)
    amounts.forEach((value, i) => {
      change.run(value, id)
      date.run('-' + (amounts.length - 1 - i) + ' days', id)
    })
  }
}

export async function preview({ samplePrices = false, livePhotoSearch = false, visualSearchAiChatClient } = {}) {
  const ctx = createTestContext()
  ctx.adminKey = randomUUID()
  const servers = []
  let db
  function close() {
    for (const http of servers) {
      http.close()
      http.closeAllConnections()
    }
    if (db?.open) db.close()
    ctx.cleanup()
  }

  try {
    const api = createApp({
      ...ctx, demoLoginEnabled: true, aiApiKey: '',
      ...(!livePhotoSearch && { imageSearchApiKey: visualSearchAiChatClient ? 'fixture' : '' }),
      visualSearchAiChatClient,
      wechatOfficialAccountAppId: '', wechatOfficialAccountAppSecret: '', wechatOfficialAccountToken: ''
    })
    db = api.locals.db
    if (samplePrices) db.transaction(samplePriceHistory)(db)

    // Keep the interactive example current without touching existing accounts.
    const today = getStoreDateTime().date
    const add = db.prepare(`INSERT INTO care_plans(id, pet_id, title, kind, due_on, every_days, order_item_id)
      VALUES (?, ?, ?, ?, date(?, ?), ?, ?)`)
    add.run('demo-groom', 'pet_001', '梳梳毛，清洁小爪子', 'groom', today, '+0 days', 7, null)
    add.run('demo-weigh', 'pet_002', '记录体重', 'weigh', today, '+0 days', 30, null)
    add.run('demo-play', 'pet_002', '换一支逗猫棒', 'play', today, '+2 days', 0, null)
    add.run('demo-restock', 'pet_001', '补充猫粮', 'restock', today, '+5 days', 30, 'order_item_001')

    async function serve(directory) {
      const site = express()
      site.use(express.static(resolve(directory)))
      site.use(api)
      const http = site.listen(0, '127.0.0.1')
      servers.push(http)
      await once(http, 'listening')
      return 'http://127.0.0.1:' + http.address().port + '/#'
    }

    return { shop: await serve('dist'), admin: await serve('admin/dist'), db, ctx, close }
  } catch (error) {
    close()
    throw error
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { shop, admin, ctx, close } = await preview({ samplePrices: true, livePhotoSearch: true })
  console.log('商城', shop + '/', '\n后台', admin + '/', '\n临时后台口令', ctx.adminKey)
  console.log('已启用独立演示数据，含模拟调价记录。按 Ctrl+C 退出并清理。')
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
}
