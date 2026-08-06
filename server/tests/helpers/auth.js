import { randomBytes, randomUUID } from 'node:crypto'

function toSqlTimestamp(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ')
}

export function createDemoUserAuthHeader(db) {
  const issuedAt = new Date()
  const expiresAt = new Date(issuedAt)
  expiresAt.setUTCDate(expiresAt.getUTCDate() + 30)
  const timestamp = toSqlTimestamp(issuedAt)
  const token = randomBytes(24).toString('base64url')

  db.prepare(
    `
      INSERT INTO user_sessions (
        id,
        user_id,
        token,
        provider,
        provider_subject,
        expires_at,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
  ).run(
    `session_test_${randomUUID().slice(0, 8)}`,
    'u_demo_001',
    token,
    'wechat',
    'demo-wechat-openid',
    toSqlTimestamp(expiresAt),
    timestamp,
    timestamp
  )

  return { Authorization: `Bearer ${token}` }
}
