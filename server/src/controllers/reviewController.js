import { success } from '../utils/apiResponse.js'
import { moderate, publicReviews, reviewQueue, saveReview } from '../services/reviews.js'

export function readReviews(req, res) {
  const { kind, id } = req.params
  res.json(success(publicReviews(req.app.locals.db, kind, id, req.query.page)))
}

export function writeReview(req, res) {
  const { kind, id } = req.params
  const review = saveReview(req.app.locals.db, req.user.id, kind, id, req.body, req.method === 'DELETE')
  res.json(success({ review }))
}

export function listReviews(req, res) {
  res.json(success(reviewQueue(req.app.locals.db, req.query)))
}

export function updateReview(req, res) {
  moderate(req.app.locals.db, req.params.id, req.body)
  res.json(success({ updated: true }))
}
