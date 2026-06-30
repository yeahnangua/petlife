import { success } from '../utils/apiResponse.js'
import {
  getCategories,
  getProductDetail,
  getProducts,
  getServiceDetail,
  getServices,
  getStoreSlots,
  getStores
} from '../services/catalogService.js'

const mobileNetModelBaseUrl = 'https://storage.googleapis.com/tfjs-models/savedmodel/mobilenet_v2_1.0_224'
const mobileNetModelAssets = new Set([
  'model.json',
  'group1-shard1of4',
  'group1-shard2of4',
  'group1-shard3of4',
  'group1-shard4of4'
])
const modelAssetCache = 'public, max-age=86400, s-maxage=31536000, immutable'

function getDb(req) {
  return req.app.locals.db
}

export async function getMobileNetModelAsset(req, res, next) {
  try {
    const asset = req.params.asset
    if (!mobileNetModelAssets.has(asset)) {
      next()
      return
    }

    const upstream = await fetch(`${mobileNetModelBaseUrl}/${asset}`)
    if (!upstream.ok) {
      res.status(502).send('model asset unavailable')
      return
    }

    res.set('Cache-Control', modelAssetCache)
    res.type(asset === 'model.json' ? 'application/json' : 'application/octet-stream')
    res.send(Buffer.from(await upstream.arrayBuffer()))
  } catch (error) {
    next(error)
  }
}

export function listCategories(req, res, next) {
  try {
    const list = getCategories(getDb(req))
    res.json(success({ list }))
  } catch (error) {
    next(error)
  }
}

export function listProducts(req, res, next) {
  try {
    const data = getProducts(getDb(req), req.query)
    res.json(success(data))
  } catch (error) {
    next(error)
  }
}

export function getProduct(req, res, next) {
  try {
    const item = getProductDetail(getDb(req), req.params.id)
    res.json(success({ item }))
  } catch (error) {
    next(error)
  }
}

export function listServices(req, res, next) {
  try {
    const data = getServices(getDb(req), req.query)
    res.json(success(data))
  } catch (error) {
    next(error)
  }
}

export function getService(req, res, next) {
  try {
    const item = getServiceDetail(getDb(req), req.params.id)
    res.json(success({ item }))
  } catch (error) {
    next(error)
  }
}

export function listStores(req, res, next) {
  try {
    const list = getStores(getDb(req))
    res.json(success({ list }))
  } catch (error) {
    next(error)
  }
}

export function listStoreSlots(req, res, next) {
  try {
    const data = getStoreSlots(getDb(req), req.params.id, req.query)
    res.json(success({ list: data.list }))
  } catch (error) {
    next(error)
  }
}
