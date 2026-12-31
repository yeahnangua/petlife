import { careRouter } from './care.js'
import { inboxRouter } from './inbox.js'
import { supportRouter } from './support.js'
import { returnsRouter } from './returns.js'
import { writeReview } from '../controllers/reviewController.js'
import { listFavorites, saveFavorites, deleteFavorite } from '../controllers/favoriteController.js'
import { Router } from 'express'
import { requireUserAuth } from '../middleware/requireUserAuth.js'
import { uploadImage } from '../middleware/uploadImage.js'
import { createAddress, deleteAddress, listUserAddresses, updateAddress } from '../controllers/userAddressController.js'
import {
  cancelBooking,
  rescheduleBooking,
  createBooking,
  getUserBooking,
  listUserBookings
} from '../controllers/userBookingController.js'
import { joinWaitlist, leaveWaitlist, listWaitlist } from '../controllers/userWaitlistController.js'
import {
  clearInvalidCartItems,
  createCartItem,
  getUserCart,
  listReplenishment,
  refillCart,
  removeCartItem,
  updateChoice,
  updateSelection,
  updateCartItem
} from '../controllers/userCartController.js'
import { claimUserCoupon, listUserCouponsController } from '../controllers/userCouponController.js'
import {
  cancelOrder,
  confirmReceipt,
  createOrder,
  getUserOrder,
  listUserOrders
} from '../controllers/userOrderController.js'
import { selectPreferredPet, createPet, deletePet, listUserPets, updatePet, showJournal, writeWeight, setArchived } from '../controllers/userPetController.js'
import { getUserProfile, updateUserProfile } from '../controllers/userProfileController.js'
import { uploadImageFile } from '../controllers/uploadController.js'

export function createUserRouter() {
  const router = Router()

  router.use(requireUserAuth)
  router.use('/care', careRouter())
  router.use('/inbox', inboxRouter())
  router.use('/support', supportRouter())
  router.use('/returns', returnsRouter())
  router.get('/favorites', listFavorites)
  router.post('/favorites', saveFavorites)
  router.delete('/favorites/:id', deleteFavorite)
  router.post('/uploads/images', uploadImage, uploadImageFile)
  router.put('/reviews/:kind/:id', writeReview)
  router.delete('/reviews/:kind/:id', writeReview)
  router.get('/profile', getUserProfile)
  router.put('/profile', updateUserProfile)
  router.get('/addresses', listUserAddresses)
  router.post('/addresses', createAddress)
  router.put('/addresses/:id', updateAddress)
  router.delete('/addresses/:id', deleteAddress)
  router.get('/pets', listUserPets)
  router.post('/pets', createPet)
  router.put('/pets/preferred', selectPreferredPet)
  router.put('/pets/:id', updatePet)
  router.get('/pets/:id/journal', showJournal)
  router.put('/pets/:id/weight', writeWeight)
  router.put('/pets/:id/archive', setArchived)
  router.delete('/pets/:id', deletePet)
  router.get('/replenishment', listReplenishment)
  router.post('/replenishment', refillCart)
  router.get('/cart', getUserCart)
  router.put('/cart/selection', updateSelection)
  router.put('/cart/items/:id/choice', updateChoice)
  router.post('/cart/items', createCartItem)
  router.put('/cart/items/:id', updateCartItem)
  router.delete('/cart/items/:id', removeCartItem)
  router.delete('/cart/invalid-items', clearInvalidCartItems)
  router.get('/coupons', listUserCouponsController)
  router.post('/coupons/:id/claim', claimUserCoupon)
  router.post('/orders', createOrder)
  router.get('/orders', listUserOrders)
  router.get('/orders/:id', getUserOrder)
  router.post('/orders/:id/cancel', cancelOrder)
  router.post('/orders/:id/receipt', confirmReceipt)
  router.post('/bookings', createBooking)
  router.get('/bookings', listUserBookings)
  router.get('/bookings/:id', getUserBooking)
  router.post('/bookings/:id/cancel', cancelBooking)
  router.post('/bookings/:id/reschedule', rescheduleBooking)
  router.get('/waitlist', listWaitlist)
  router.post('/waitlist', joinWaitlist)
  router.post('/waitlist/:id/leave', leaveWaitlist)

  return router
}
