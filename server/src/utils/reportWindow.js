import { AppError } from './appError.js'
import { requireDateString } from './validators.js'

export function shiftDay(day, offset) {
  return new Date(Date.parse(day + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10)
}

// created_at is stored as UTC text. Compare unmodified indexed columns to a
// half-open range, so a day in a report has the exact same rows as its link.
function startUtc(date) {
  return new Date(date + 'T00:00:00+08:00').toISOString().slice(0, 19).replace('T', ' ')
}

export function reportWindow(end, length, today) {
  requireDateString(end, '截止日期')
  if (end > today || end < '1900-01-01') throw new AppError(400, 40000, '请选择今天或以前的日期')
  const start = shiftDay(end, 1 - length)
  return { start, end, first: startUtc(start), next: startUtc(shiftDay(end, 1)) }
}
