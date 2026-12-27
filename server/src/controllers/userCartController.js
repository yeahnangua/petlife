import { getReplenishment, addReplenishment } from '../services/replenishment.js'
import { success } from '../utils/apiResponse.js'
import {
  addCartItemForUser,
  clearInvalidCartItemsForUser,
  deleteCartItemForUser,
  getCart,
  selectCart,
  replaceCartChoice,
  updateCartItemForUser
} from '../services/cartService.js'

export function getUserCart(req, res, next) {
  try {
    const data = getCart(req.app.locals.db, req.user.id)
    res.json(success(data))
  } catch (error) {
    next(error)
  }
}

export function createCartItem(req, res, next) {
  try {
    const item = addCartItemForUser(req.app.locals.db, req.user.id, req.body)
    res.json(success({ item }))
  } catch (error) {
    next(error)
  }
}

export function updateCartItem(req, res, next) {
  try {
    const item = updateCartItemForUser(req.app.locals.db, req.user.id, req.params.id, req.body)
    res.json(success({ item }))
  } catch (error) {
    next(error)
  }
}

export function removeCartItem(req, res, next) {
  try {
    const item = deleteCartItemForUser(req.app.locals.db, req.user.id, req.params.id, req.body)
    res.json(success({ item }))
  } catch (error) {
    next(error)
  }
}

export function clearInvalidCartItems(req, res, next) {
  try {
    const data = clearInvalidCartItemsForUser(req.app.locals.db, req.user.id, req.body)
    res.json(success(data))
  } catch (error) {
    next(error)
  }
}

export function updateSelection(req, res) {
  res.json(success(selectCart(req.app.locals.db, req.user.id, req.body)))
}

export function updateChoice(req, res) {
  res.json(success(replaceCartChoice(req.app.locals.db, req.user.id, req.params.id, req.body)))
}

export function listReplenishment(req, res) {
  res.json(success(getReplenishment(req.app.locals.db, req.user.id)))
}

export function refillCart(req, res) {
  res.json(success(addReplenishment(req.app.locals.db, req.user.id, req.body)))
}
