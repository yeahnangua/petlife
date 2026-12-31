import { getDashboardSummary } from '../repositories/dashboardRepository.js'
import { weeklyDemand } from '../services/storeSchedule.js'
import { success } from '../utils/apiResponse.js'

export function getAdminDashboard(req, res) {
  const db = req.app.locals.db
  const summary = getDashboardSummary(db, req.query.days, req.query.end)
  res.json(success({ ...summary, demand: weeklyDemand(db) }))
}
