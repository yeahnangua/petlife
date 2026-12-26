// Shared, disposable preview. Never point a browser test at the developer's database.
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createApp } from '../server/src/app.js'
import { createTestContext } from '../server/tests/helpers/createTestContext.js'

const express = createRequire(new URL('../server/package.json', import.meta.url))('express')

export async function preview() {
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
      ...ctx, demoLoginEnabled: true, aiApiKey: '', imageSearchApiKey: '', visionApiKey: '',
      wechatOfficialAccountAppId: '', wechatOfficialAccountAppSecret: '', wechatOfficialAccountToken: ''
    })
    db = api.locals.db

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
  const { shop, admin, ctx, close } = await preview()
  console.log('商城', shop + '/', '\n后台', admin + '/', '\n临时后台口令', ctx.adminKey)
  console.log('已启用独立演示数据，按 Ctrl+C 退出并清理。')
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
}
