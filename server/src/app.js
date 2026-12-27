import { mkdirSync } from 'node:fs'
import express from 'express'
import { loadEnv } from './config/env.js'
import { createDatabase } from './db/index.js'
import { migrate } from './db/migrate.js'
import { ensureDemoCoupons, isDatabaseEmpty, seed } from './db/seed.js'
import { apiCache } from './middleware/apiCache.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './middleware/notFound.js'
import { securityHeaders } from './middleware/securityHeaders.js'
import { createRateLimiter } from './middleware/rateLimit.js'
import { createAuthRouter } from './routes/auth.js'
import { createAdminRouter } from './routes/admin.js'
import { createPublicRouter } from './routes/public.js'
import { createUserRouter } from './routes/user.js'
import { createWechatRouter } from './routes/wechat.js'
import { createSiliconFlowChatClient } from './services/aiConsultService.js'
import { createWechatOfficialAccountClient } from './services/wechatOfficialAccountClient.js'
import { success } from './utils/apiResponse.js'

function initializeDatabase(config, existingDatabase) {
  if (existingDatabase) {
    return existingDatabase
  }

  const db = createDatabase(config.dbPath)
  migrate(db)

  if (config.demoLoginEnabled) {
    // Never call the destructive demo reset on a database with business data,
    // even if there are no users yet.
    db.transaction(() => {
      if (isDatabaseEmpty(db)) seed(db)
      if (db.prepare("SELECT 1 FROM users WHERE id='u_demo_001'").get()) ensureDemoCoupons(db)
    }).immediate()
  }
  return db
}

function createImageSearchAiConfig(config) {
  return {
    ...config,
    aiApiKey: config.imageSearchApiKey,
    aiBaseUrl: config.imageSearchBaseUrl,
    aiTimeoutMs: config.imageSearchTimeoutMs
  }
}

function createVisionAiConfig(config) {
  return {
    ...config,
    aiApiKey: config.visionApiKey,
    aiModel: config.visionModel,
    aiBaseUrl: config.visionBaseUrl,
    aiTimeoutMs: config.visionTimeoutMs
  }
}

export function createApp(overrides = {}) {
  const config = loadEnv(overrides)
  const db = initializeDatabase(config, overrides.database)

  mkdirSync(config.uploadDir, { recursive: true })

  const app = express()
  app.disable('x-powered-by')
  app.use(securityHeaders)
  app.locals.config = config
  app.locals.db = db
  app.locals.aiChatClient = overrides.aiChatClient ?? createSiliconFlowChatClient(config)
  app.locals.visualSearchAiChatClient =
    overrides.visualSearchAiChatClient ?? createSiliconFlowChatClient(createImageSearchAiConfig(config))
  app.locals.visionChatClient =
    overrides.visionChatClient ?? createSiliconFlowChatClient(createVisionAiConfig(config))
  app.locals.wechatOfficialAccountClient =
    overrides.wechatOfficialAccountClient ?? createWechatOfficialAccountClient(config)

  app.use(express.json({ limit: '4mb' }))
  // 放在 apiCache 之前，健康检查必须每次真的查一下库
  app.get('/api/health', (req, res) => {
    db.prepare('SELECT 1').get()
    res.json(success({ status: 'up' }))
  })
  app.use(apiCache)
  app.use('/uploads', express.static(config.uploadDir))
  app.use('/api/public', createPublicRouter())
  app.use('/api/auth', createRateLimiter({ max: 30, key: req => req.ip + ':auth' }), createAuthRouter())
  app.use('/api/user', createUserRouter())
  app.use('/api/admin/session', createRateLimiter({ windowMs: 60_000, max: 12, key: req => req.ip + ':admin-login' }))
  app.use('/api/admin', createAdminRouter())
  app.use('/api/wechat', createWechatRouter())
  app.use(notFound)
  app.use(errorHandler)

  return app
}
