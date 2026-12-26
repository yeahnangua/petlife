import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createTestContext } from './helpers/createTestContext.js'
import { createDatabase } from '../src/db/index.js'
import { migrate } from '../src/db/migrate.js'
import { seed } from '../src/db/seed.js'
import { backup, restore } from '../src/db/snapshot.js'
import { loginWithDemoWechat } from '../src/services/authService.js'

let ctx, db, snapshot, restored
beforeEach(() => {
  ctx = createTestContext()
  db = createDatabase(ctx.dbPath)
  db.pragma('journal_mode = WAL')
  migrate(db)
  seed(db)
  snapshot = join(ctx.rootDir, 'snapshot')
  restored = join(ctx.rootDir, 'recovered')
  mkdirSync(join(ctx.uploadDir, '2026'))
  writeFileSync(join(ctx.uploadDir, '2026/avatar.jpg'), 'photo')
})
afterEach(() => {
  db.close()
  ctx.cleanup()
})

it('recovers committed WAL contents and nested uploads, without restoring old sessions', async () => {
  loginWithDemoWechat(db)
  db.exec('UPDATE products SET stock=12')
  await backup(ctx, snapshot)
  db.exec('UPDATE products SET stock=4')
  await restore(snapshot, restored)
  const recovered = createDatabase(join(restored, 'petlife.sqlite'))
  try {
    expect(recovered.prepare('SELECT stock FROM products LIMIT 1').get().stock).toBe(12)
    expect(recovered.prepare('SELECT * FROM user_sessions').all()).toHaveLength(0)
    expect(db.prepare('SELECT * FROM user_sessions').all()).toHaveLength(1)
    expect(db.prepare('SELECT stock FROM products LIMIT 1').get().stock).toBe(4)
    expect(readFileSync(join(restored, 'uploads/2026/avatar.jpg'), 'utf8')).toBe('photo')
  } finally { recovered.close() }
})

it('rejects missing or modified backup files, symlinks, and pre-existing destinations', async () => {
  await backup(ctx, snapshot)
  await expect(restore(snapshot, ctx.dataDir)).rejects.toMatchObject({ code: 'EEXIST' })
  await expect(backup(ctx, snapshot)).rejects.toMatchObject({ code: 'EEXIST' })
  await expect(backup(ctx, join(ctx.uploadDir, 'private'))).rejects.toThrow('inside source')
  writeFileSync(join(snapshot, 'uploads/2026/avatar.jpg'), 'modified')
  await expect(restore(snapshot, restored)).rejects.toThrow('checksum')
  expect(existsSync(restored)).toBe(false)
  symlinkSync(ctx.dbPath, join(ctx.uploadDir, 'link'))
  await expect(backup(ctx, restored)).rejects.toThrow('symbolic link')
  expect(existsSync(restored)).toBe(false)
  expect(existsSync(ctx.dbPath)).toBe(true)
})
