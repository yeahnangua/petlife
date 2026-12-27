import { createRateLimiter } from '../middleware/rateLimit.js'
import { success } from '../utils/apiResponse.js'
import { Router } from 'express'
import {
  finishWechatOAuth,
  getSession,
  logout,
  startWechatOAuth,
  wechatLogin
} from '../controllers/authController.js'

export function createAuthRouter() {
  const router = Router()

  router.get('/options', (req, res) => {
    const { demoLoginEnabled, wechatOfficialAccountAppId, wechatOfficialAccountAppSecret } = req.app.locals.config
    const demo = demoLoginEnabled && Boolean(req.app.locals.db.prepare("SELECT 1 FROM users WHERE id='u_demo_001'").get())
    res.json(success({ demo, wechat: Boolean(wechatOfficialAccountAppId && wechatOfficialAccountAppSecret) }))
  })
  router.post('/wechat-login', createRateLimiter({ max: 30 }), wechatLogin)
  router.get('/wechat-oauth/start', createRateLimiter({ max: 30 }), startWechatOAuth)
  router.get('/wechat-oauth/callback', finishWechatOAuth)
  router.get('/session', getSession)
  router.post('/logout', logout)

  return router
}
