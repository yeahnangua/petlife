import { success } from '../utils/apiResponse.js'
import { AppError } from '../utils/appError.js'
import { favoriteIds, addFavorites, removeFavorite } from '../repositories/favoriteRepository.js'
import { lookupProducts, productIds } from '../services/catalogService.js'

export function listFavorites(req, res) {
  res.json(success({ ids: favoriteIds(req.app.locals.db, req.user.id) }))
}

export function saveFavorites(req, res) {
  const ids = productIds(req.body?.ids)
  const db = req.app.locals.db
  const result = db.transaction(() => {
    addFavorites(db, req.user.id, [...ids].reverse())
    const saved = favoriteIds(db, req.user.id)
    if (ids.length === 1 && !saved.includes(ids[0])) throw new AppError(404, 40400, 'product not found')
    return saved
  }).immediate()
  res.json(success({ ids: result }))
}

export function deleteFavorite(req, res) {
  removeFavorite(req.app.locals.db, req.user.id, req.params.id)
  listFavorites(req, res)
}

export function lookup(req, res) {
  res.json(success({ list: lookupProducts(req.app.locals.db, req.body?.ids) }))
}
