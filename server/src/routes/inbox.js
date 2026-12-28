import { priceTarget, priceTargets, savePriceTarget, removePriceTarget } from '../services/memberPrices.js'
import { Router } from 'express'
import { inboxSummary, listInbox, readInbox, watchList, watchStatus, watchStock } from '../services/inbox.js'
import { success } from '../utils/apiResponse.js'

export function inboxRouter() {
  const router = Router()
  const respond = run => (req, res) => {
    res.json(success(run(req.app.locals.db, req.user.id, req)))
  }
  router.get('/', respond((db, user, req) => listInbox(db, user, req.query)))
  router.get('/summary', respond(inboxSummary))
  router.post('/read', respond((db, user, req) => readInbox(db, user, req.body)))
  router.get('/prices', respond(priceTargets))
  router.get('/prices/:id', respond((db, user, req) => priceTarget(db, user, req.params.id)))
  router.put('/prices/:id', respond((db, user, req) => savePriceTarget(db, user, req.params.id, req.body?.target)))
  router.delete('/prices/:id', respond((db, user, req) => removePriceTarget(db, user, req.params.id)))
  router.get('/watches', respond(watchList))
  router.get('/watches/:product', respond((db, user, req) => watchStatus(db, user, req.params.product)))
  router.put('/watches/:product', respond((db, user, req) => watchStock(db, user, req.params.product, true)))
  router.delete('/watches/:product', respond((db, user, req) => watchStock(db, user, req.params.product, false)))
  return router
}
