import { success } from '../utils/apiResponse.js'
import { claimCoupon, getCouponOffers, getUserCoupons } from '../services/couponService.js'

export function listUserCouponsController(req, res, next) {
  try {
    const data = { list: getUserCoupons(req.app.locals.db, req.user.id, req.query) }
    if (req.query.offers === '1') data.offers = getCouponOffers(req.app.locals.db, req.user.id)
    res.json(success(data))
  } catch (error) {
    next(error)
  }
}

export function claimUserCoupon(req, res) {
  const item = claimCoupon(req.app.locals.db, req.user.id, req.params.id)
  res.status(201).json(success({ item }))
}
