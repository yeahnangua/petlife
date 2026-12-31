import { success } from '../utils/apiResponse.js'
import {
  createAdminService,
  deleteAdminService,
  getAdminServices,
  updateAdminService
} from '../services/adminCatalogService.js'
import { createAdminServiceAiDraft } from '../services/adminServiceAiDraftService.js'

export function listAdminServices(req, res, next) {
  try {
    res.json(success(getAdminServices(req.app.locals.db, req.query)))
  } catch (error) {
    next(error)
  }
}

export async function createServiceAiDraft(req, res, next) {
  try {
    const data = await createAdminServiceAiDraft({
      config: req.app.locals.config,
      chatClient: req.app.locals.aiChatClient,
      body: req.body
    })
    res.json(success(data))
  } catch (error) {
    next(error)
  }
}

export function createService(req, res, next) {
  try {
    const item = createAdminService(req.app.locals.db, req.body)
    res.status(201).json(success({ item }))
  } catch (error) {
    next(error)
  }
}

export function updateService(req, res, next) {
  try {
    const item = updateAdminService(req.app.locals.db, req.params.id, req.body)
    res.json(success({ item }))
  } catch (error) {
    next(error)
  }
}

export function deleteService(req, res, next) {
  try {
    const item = deleteAdminService(req.app.locals.db, req.params.id, req.query.revision, req.query.waitlist_review)
    res.json(success({ item }))
  } catch (error) {
    next(error)
  }
}
