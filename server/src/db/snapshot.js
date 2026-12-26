import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { loadEnv } from '../config/env.js'
import { migrate } from './migrate.js'

const filename = 'petlife.sqlite'

async function checksum(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

// Read filenames from the filesystem, never use manifest entries as paths.
async function copyUploads(source, destination, folder = 'uploads') {
  const files = []
  await mkdir(destination, { mode: 0o700 })
  for (const name of (await readdir(source)).sort()) {
    const from = join(source, name)
    const to = join(destination, name)
    const info = await lstat(from)
    if (info.isDirectory()) {
      files.push(...await copyUploads(from, to, folder + '/' + name))
    } else if (info.isFile()) {
      await copyFile(from, to)
      files.push({ name: folder + '/' + name, sha256: await checksum(to) })
    } else {
      throw new Error('Unsupported file or symbolic link in uploads')
    }
  }
  return files
}

async function freshDirectory(target, source, run) {
  if (!(await lstat(source)).isDirectory()) throw new Error('Expected a regular source directory')
  const parent = await realpath(dirname(resolve(target)))
  const path = join(parent, basename(resolve(target)))
  const rel = relative(await realpath(source), path)
  if (!rel || (rel !== '..' && !rel.startsWith('..' + sep))) throw new Error('Destination inside source')
  // Only remove a directory we created ourselves. An existing target is always an error.
  await mkdir(path, { mode: 0o700 })
  try {
    await run(path)
    return path
  } catch (error) {
    await rm(path, { recursive: true, force: true })
    throw error
  }
}

function verify(db) {
  if (db.pragma('integrity_check', { simple: true }) !== 'ok' || db.pragma('foreign_key_check').length) {
    throw new Error('SQLite integrity check failed')
  }
  for (const name of ['products', 'users', 'orders', 'bookings']) db.prepare('SELECT id FROM ' + name + ' LIMIT 1').get()
}

export async function backup({ dbPath, uploadDir }, target) {
  return freshDirectory(target, uploadDir, async out => {
    const copy = join(out, filename)
    const live = new Database(dbPath, { readonly: true, fileMustExist: true })
    try {
      await live.backup(copy)
    } finally {
      live.close()
    }
    const snapshot = new Database(copy, { fileMustExist: true })
    try {
      verify(snapshot)
      // Restoring a snapshot must not revive sessions or outstanding OAuth requests.
      snapshot.pragma('secure_delete = ON')
      snapshot.exec('DELETE FROM user_sessions; DELETE FROM wechat_oauth_states; VACUUM;')
    } finally {
      snapshot.close()
    }
    const files = [{ name: filename, sha256: await checksum(copy) },
      ...await copyUploads(uploadDir, join(out, 'uploads'))]
    await writeFile(join(out, 'manifest.json'), JSON.stringify({ version: 1, created: new Date().toISOString(), files }, null, 2))
  })
}

export async function restore(source, target) {
  return freshDirectory(target, source, async out => {
    const manifest = join(source, 'manifest.json')
    const database = join(source, filename)
    const uploads = join(source, 'uploads')
    if (!(await lstat(manifest)).isFile() || !(await lstat(database)).isFile() || !(await lstat(uploads)).isDirectory()) {
      throw new Error('Unexpected backup layout')
    }
    const meta = JSON.parse(await readFile(manifest, 'utf8'))
    const copy = join(out, filename)
    await copyFile(database, copy)
    const files = [{ name: filename, sha256: await checksum(copy) },
      ...await copyUploads(uploads, join(out, 'uploads'))]
    if (meta.version !== 1 || JSON.stringify(meta.files) !== JSON.stringify(files)) throw new Error('Backup checksum mismatch')
    const db = new Database(copy, { fileMustExist: true })
    try {
      verify(db)
      migrate(db)
      verify(db)
    } finally {
      db.close()
    }
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , action, source, target] = process.argv
  if (action === 'backup' && source && !target) {
    console.log('备份完成', await backup(loadEnv(), source))
  } else if (action === 'restore' && source && target) {
    const path = await restore(source, target)
    console.log('已校验并恢复到独立目录，当前服务未切换。')
    console.log('DB_PATH=' + join(path, filename) + '\nUPLOAD_DIR=' + join(path, 'uploads'))
  } else {
    throw new Error('Use db:backup -- <new-directory> or db:restore -- <backup> <new-directory>')
  }
}
