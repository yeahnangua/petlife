import { readReviews } from '../controllers/reviewController.js'
import { lookup } from '../controllers/favoriteController.js'
import { Router } from 'express'
import { createRateLimiter } from '../middleware/rateLimit.js'
import { createAiConsult } from '../controllers/aiConsultController.js'
import { visualCatalog, getVisualSearchOptions, recognizeVisualSearch, scoreVisualSearch } from '../controllers/visualSearchController.js'
import {
  getProduct,
  getService,
  listCategories,
  listProducts,
  listServices,
  listStoreSlots,
  listStores
} from '../controllers/publicController.js'

export function createPublicRouter() {
  const router = Router()

  router.get('/reviews/:kind/:id', readReviews)
  router.get('/categories', listCategories)
  router.get('/products', listProducts)
  router.post('/products/lookup', lookup)
  router.get('/products/:id', getProduct)
  router.get('/services', listServices)
  router.get('/services/:id', getService)
  router.get('/stores', listStores)
  router.get('/stores/:id/slots', listStoreSlots)
  router.post('/ai-consult', createRateLimiter({ windowMs: 60_000, max: 20, key: req => req.ip + ':ai-consult' }), createAiConsult)
  router.get('/visual-search/catalog', visualCatalog)
  router.get('/visual-search/options', getVisualSearchOptions)
  router.post('/visual-search/recognize', createRateLimiter({ windowMs: 60_000, max: 20, key: req => req.ip + ':visual' }), recognizeVisualSearch)
  router.post('/visual-search/similarity', createRateLimiter({ windowMs: 60_000, max: 40, key: req => req.ip + ':visual' }), scoreVisualSearch)

  return router
}
