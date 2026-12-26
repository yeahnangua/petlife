import { randomUUID, timingSafeEqual } from 'node:crypto'
import { AppError } from '../utils/appError.js'
import { success } from '../utils/apiResponse.js'

const cookieName = 'petlife_staff'
const lifetime = 8 * 60 * 60 * 1000
const idleLimit = 60 * 60 * 1000
const maxSessions = 256

function validKey(req) {
  const key = req.app.locals.config.adminKey
  const provided = req.get('x-admin-key')
  if (!key || !provided) return false
  const expected = Buffer.from(key)
  const actual = Buffer.from(provided)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

function cookieOptions(req) {
  return { path: '/api/admin', sameSite: 'strict', httpOnly: true, secure: req.app.locals.config.production || req.secure }
}

function cookieValue(req) {
  // Only the opaque UUID issued here can match a record. Reject ambiguous cookies.
  const prefix = cookieName + '='
  const matches = (req.get('cookie') || '').split(';').map(part => part.trim()).filter(part => part.startsWith(prefix))
  return matches.length === 1 ? matches[0].slice(prefix.length) : undefined
}

function expired(session, now) {
  return session.expires <= now || session.lastSeen + idleLimit <= now
}

// PetLife runs a single API process per SQLite database. Sessions disappear
// on restart and are never included in snapshots. The browser needs BOTH an
// HttpOnly cookie and the matching per-login header on every API request.
export function createStaffSessions() {
  const sessions = new Map()

  function login(req, res) {
    if (!validKey(req)) throw new AppError(401, 40100, '管理员密钥无效，请重新输入。')
    const now = Date.now()
    for (const [id, session] of sessions) if (expired(session, now)) sessions.delete(id)
    sessions.delete(cookieValue(req))
    if (sessions.size >= maxSessions) sessions.delete(sessions.keys().next().value)
    const id = randomUUID()
    const marker = randomUUID()
    sessions.set(id, { marker, expires: now + lifetime, lastSeen: now })
    res.cookie(cookieName, id, { ...cookieOptions(req), maxAge: lifetime })
    res.json(success({ marker }))
  }

  function match(req) {
    const id = cookieValue(req)
    const session = sessions.get(id)
    if (!session || session.marker !== req.get('x-petlife-session')) return false
    const now = Date.now()
    if (expired(session, now)) {
      sessions.delete(id)
      return false
    }
    session.lastSeen = now
    return true
  }

  function logout(req, res) {
    if (!match(req)) throw new AppError(401, 40100, 'unauthorized')
    sessions.delete(cookieValue(req))
    res.clearCookie(cookieName, cookieOptions(req))
    res.json(success({}))
  }

  function authorize(req, _res, next) {
    // Preserve direct API clients. Never fall back to the ambient cookie when
    // an explicit integration key was provided and rejected.
    if (req.get('x-admin-key') !== undefined ? validKey(req) : match(req)) return next()
    next(new AppError(401, 40100, 'unauthorized'))
  }

  return { login, logout, authorize }
}
