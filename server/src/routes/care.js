import { Router } from 'express'
import { careHistory, getCalendar, changePlan } from '../services/petCare.js'
import { success } from '../utils/apiResponse.js'

export function careRouter() {
  const router = Router()
  router.get('/', (req, res) => {
    res.json(success(getCalendar(req.app.locals.db, req.user.id, req.query)))
  })
  router.get('/history', (req, res) => {
    res.json(success(careHistory(req.app.locals.db, req.user.id, req.query)))
  })
  const change = action => (req, res) => {
    res.json(success(changePlan(req.app.locals.db, req.user.id, req.params.id, action, req.body)))
  }
  router.post('/', change('create'))
  router.put('/:id', change('edit'))
  router.post('/:id/complete', change('complete'))
  router.post('/:id/postpone', change('postpone'))
  router.post('/:id/undo', change('undo'))
  router.delete('/:id', change('delete'))
  return router
}
