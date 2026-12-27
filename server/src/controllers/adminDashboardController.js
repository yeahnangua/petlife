import { getDashboardSummary } from '../repositories/dashboardRepository.js'
import { success } from '../utils/apiResponse.js'

export function getAdminDashboard(req, res) {
  res.json(success(getDashboardSummary(req.app.locals.db, req.query.days, req.query.end)))
}
