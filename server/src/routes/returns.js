import { Router } from 'express'
import { success } from '../utils/apiResponse.js'
import { applyReturn, listReturns, returnDetail, returnItem, updateReturn } from '../services/productReturns.js'

export function returnsRouter(staff = false) {
  const router = Router()
  const actor = req => staff ? { staff: true } : { user: req.user.id }
  router.get('/', (req, res) => {
    res.json(success(listReturns(req.app.locals.db, actor(req), req.query)))
  })
  if (!staff) {
    router.get('/items/:item', (req, res) => {
      res.json(success(returnItem(req.app.locals.db, req.user.id, req.params.item)))
    })
    router.post('/items/:item', (req, res) => {
      res.status(201).json(success(applyReturn(req.app.locals.db, req.user.id, req.params.item, req.body)))
    })
  }
  router.get('/:id', (req, res) => {
    res.json(success(returnDetail(req.app.locals.db, actor(req), req.params.id)))
  })
  router.post('/:id', (req, res) => {
    res.json(success(updateReturn(req.app.locals.db, actor(req), req.params.id, req.body)))
  })
  return router
}
