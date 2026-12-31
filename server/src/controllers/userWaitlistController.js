import { success } from '../utils/apiResponse.js'
import {
  joinBookingWaitlist,
  leaveBookingWaitlist,
  listBookingWaitlist
} from '../services/bookingWaitlist.js'

export function listWaitlist(req, res, next) {
  try {
    const options = { weekOnly: req.query.view === 'week', fromWaitlist: req.query.fromWaitlist }
    res.json(success(listBookingWaitlist(req.app.locals.db, req.user.id, new Date(), options)))
  } catch (error) {
    next(error)
  }
}

export function joinWaitlist(req, res, next) {
  try {
    const entry = joinBookingWaitlist(req.app.locals.db, req.user.id, req.body ?? {})
    res.status(201).json(success({ entry }))
  } catch (error) {
    next(error)
  }
}

export function leaveWaitlist(req, res, next) {
  try {
    const entry = leaveBookingWaitlist(req.app.locals.db, req.user.id, req.params.id, new Date(), req.body?.expected_status)
    res.json(success({ entry }))
  } catch (error) {
    next(error)
  }
}
