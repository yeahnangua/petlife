import { preferredPet } from '../repositories/petRepository.js'
import { success } from '../utils/apiResponse.js'
import {
  choosePreferredPet,
  createUserPet,
  deleteUserPet,
  getPets,
  archiveUserPet,
  getJournal,
  recordWeight,
  updateUserPet
} from '../services/profileService.js'

export function listUserPets(req, res, next) {
  try {
    const list = getPets(req.app.locals.db, req.user.id, req.query.archived === '1')
    res.json(success({ list, preferred_pet: preferredPet(req.app.locals.db, req.user.id) }))
  } catch (error) {
    next(error)
  }
}

export function selectPreferredPet(req, res) {
  const preferred_pet = choosePreferredPet(req.app.locals.db, req.user.id, req.body)
  res.json(success({ preferred_pet }))
}

export function createPet(req, res, next) {
  try {
    const item = createUserPet(req.app.locals.db, req.user.id, req.body)
    res.status(201).json(success({ item }))
  } catch (error) {
    next(error)
  }
}

export function updatePet(req, res, next) {
  try {
    const item = updateUserPet(req.app.locals.db, req.user.id, req.params.id, req.body)
    res.json(success({ item }))
  } catch (error) {
    next(error)
  }
}

export function deletePet(req, res, next) {
  try {
    const item = deleteUserPet(req.app.locals.db, req.user.id, req.params.id, req.body?.revision)
    res.json(success({ item }))
  } catch (error) {
    next(error)
  }
}

export function showJournal(req, res) {
  res.json(success(getJournal(req.app.locals.db, req.user.id, req.params.id, req.query.before)))
}

export function writeWeight(req, res) {
  res.json(success(recordWeight(req.app.locals.db, req.user.id, req.params.id, req.body ?? {})))
}

export function setArchived(req, res) {
  const item = archiveUserPet(req.app.locals.db, req.user.id, req.params.id, req.body ?? {})
  res.json(success({ item }))
}
