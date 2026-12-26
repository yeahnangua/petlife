import { Router } from 'express'
import { supportDetail, supportList, updateSupport } from '../services/support.js'
import { success } from '../utils/apiResponse.js'

// Both mounts sit behind the parent's auth middleware. The request body
// never determines who is speaking or which account can read a message.
export function supportRouter(staff = false) {
  const router = Router()
  const actor = req => staff ? { staff: true } : { user: req.user.id }
  router.get('/', (req, res) => {
    res.json(success(supportList(req.app.locals.db, actor(req), req.query)))
  })
  router.get('/:kind/:id', (req, res) => {
    res.json(success(supportDetail(req.app.locals.db, actor(req), req.params.kind, req.params.id, req.query.before)))
  })
  router.post('/:kind/:id', (req, res) => {
    res.json(success(updateSupport(req.app.locals.db, actor(req), req.params.kind, req.params.id, req.body)))
  })
  return router
}
