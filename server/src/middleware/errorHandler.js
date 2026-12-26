import { failure } from '../utils/apiResponse.js'
import { AppError } from '../utils/appError.js'

export function errorHandler(error, _req, res, _next) {
  if (error instanceof AppError) {
    res.status(error.statusCode).json(failure(error.code, error.message, error.data))
    return
  }

  if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
    // Parser errors can include the raw request body.
    const large = error.type === 'entity.too.large'
    res.status(large ? 413 : 400).json(failure(large ? 41300 : 40000, large ? '提交内容过大' : '请求格式不正确'))
    return
  }
  console.error(error)
  res.status(500).json(failure(50000, 'internal server error'))
}
