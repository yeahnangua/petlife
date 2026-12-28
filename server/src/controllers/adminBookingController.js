import { operationPage } from '../repositories/operationPage.js'
import { schedule, changeLimit, changeWeekLimits } from '../services/storeSchedule.js'
import { success } from '../utils/apiResponse.js'
import {
  getAdminBookingDetail,
  getAdminBookings,
  updateAdminBookingStatus
} from '../services/adminOperationsService.js'

export function listAdminBookings(req, res, next) {
  try {
    if (['page', 'pageSize', 'q', 'created'].some(key => key in req.query)) {
      return res.json(success(operationPage(req.app.locals.db, 'bookings', req.query)))
    }
    const list = getAdminBookings(req.app.locals.db, req.query)
    res.json(success({ list }))
  } catch (error) {
    next(error)
  }
}

export function getAdminBooking(req, res, next) {
  try {
    const booking = getAdminBookingDetail(req.app.locals.db, req.params.id)
    res.json(success({ booking }))
  } catch (error) {
    next(error)
  }
}

export function updateAdminBooking(req, res, next) {
  try {
    const booking = updateAdminBookingStatus(req.app.locals.db, req.params.id, req.body)
    res.json(success({ booking }))
  } catch (error) {
    next(error)
  }
}

export function getSchedule(req, res) {
  res.json(success(schedule(req.app.locals.db, req.query)))
}

export function setScheduleLimit(req, res) {
  res.json(success(changeLimit(req.app.locals.db, req.body ?? {})))
}

export function setWeekLimits(req, res) {
  res.json(success(changeWeekLimits(req.app.locals.db, req.body ?? {})))
}
