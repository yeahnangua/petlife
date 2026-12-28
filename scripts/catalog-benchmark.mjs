// Reproducible in-process measurements, independent of HTTP and rendering.
import { createTestContext } from '../server/tests/helpers/createTestContext.js'
import { createApp } from '../server/src/app.js'
import { getProducts } from '../server/src/services/catalogService.js'

const ctx = createTestContext()
const db = createApp({ ...ctx, demoLoginEnabled: true }).locals.db
try {
  const columns = db.prepare('PRAGMA table_info(products)').all().map(item => item.name).filter(key => key !== 'id')
  db.exec(`WITH RECURSIVE r(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM r WHERE i < 350)
    INSERT INTO products(id,${columns})
    SELECT 'sample-' || r.i || p.id, ${columns} FROM products p CROSS JOIN r`)
  console.log('Temporary catalog size', db.prepare('SELECT COUNT(*) FROM products').pluck().get())
  function measure(scenario, options) {
    const samples = []
    let response
    for (let n = 0; n < 24; n++) {
      const now = performance.now()
      response = getProducts(db, options)
      // Warm up SQLite, V8 and the file cache before taking 21 measurements.
      if (n >= 3) samples.push(performance.now() - now)
    }
    const median = samples.sort((a, b) => a - b)[10]
    return { scenario, medianMs: +median.toFixed(2), jsonBytes: Buffer.byteLength(JSON.stringify(response)), items: response.list.length }
  }
  console.table([
    measure('suggestions', { keyword: '低敏 猫粮', suggest: '1', pageSize: 5 }),
    measure('results', { keyword: '低敏 猫粮', facets: '1', pageSize: 12 }),
    measure('no match', { keyword: '猫粮', maxPrice: '40', petType: 'cat', facets: '1', pageSize: 12 }),
    measure('home', { petType: 'cat', sort: 'popular', pageSize: 8 })
  ])
} finally {
  db.close()
  ctx.cleanup()
}
