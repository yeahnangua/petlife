import { AppError } from './appError.js'

export function parsePositiveInt(value, fallback, fieldName) {
  if (value == null || value === '') {
    return fallback
  }

  const parsed = Number(value)
  if (!['number', 'string'].includes(typeof value) || !/^\d+$/.test(value) ||
      !Number.isSafeInteger(parsed) || parsed < 1) {
    throw new AppError(400, 40000, `${fieldName} must be a positive integer`)
  }

  return parsed
}

export function parsePagination(query = {}) {
  const page = parsePositiveInt(query.page, 1, 'page')
  const pageSize = parsePositiveInt(query.pageSize, 10, 'pageSize')
  if (pageSize > 100 || page > 100000) throw new AppError(400, 40000, '分页范围过大')

  return {
    page,
    pageSize,
    limit: pageSize,
    offset: (page - 1) * pageSize
  }
}

export function formatPagination(page, pageSize, total) {
  return {
    page,
    pageSize,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize)
  }
}
