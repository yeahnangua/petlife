import { careSummary, completeWeightPlans } from './petCare.js'
import { getStoreDateTime } from '../utils/storeTime.js'
import { randomUUID } from 'node:crypto'
import { AppError } from '../utils/appError.js'
import {
  requireDateString,
  requireEnum,
  requireString,
  requireStringArray
} from '../utils/validators.js'
import {
  clearDefaultAddresses,
  createAddress,
  deleteAddress,
  findAddressById,
  listAddressesByUserId,
  updateAddress
} from '../repositories/addressRepository.js'
import {
  createPet,
  petActivity,
  preferredPet,
  saveWeight,
  deletePet,
  findPetById,
  listPetsByUserId,
  updatePet
} from '../repositories/petRepository.js'
import {
  memberActivity,
  findUserById,
  updateUser
} from '../repositories/userRepository.js'
import { getAvailableCouponCount } from './couponService.js'

function now() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ')
}

function toBoolean(value) {
  return value === true || value === 1 || value === '1'
}

function mapAddress(row) {
  return {
    id: row.id,
    revision: row.revision ?? 0,
    receiver_name: row.receiver_name,
    receiver_phone: row.receiver_phone,
    region: row.region,
    detail_address: row.detail_address,
    tag: row.tag,
    is_default: Boolean(row.is_default),
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

function mapPet(row) {
  return {
    revision: row.revision ?? 0,
    archived: Boolean(row.archived),
    id: row.id,
    name: row.name,
    type: row.type,
    breed: row.breed,
    gender: row.gender,
    birthday: row.birthday,
    weight: row.weight,
    neutered: Boolean(row.neutered),
    allergies: JSON.parse(row.allergies_json || '[]'),
    preferences: JSON.parse(row.preferences_json || '[]'),
    avatar_url: row.avatar_url,
    color: row.color,
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

function validateAddressPayload(payload) {
  const receiver_phone = requireString(payload.receiver_phone, 'receiver_phone').replace(/[ ()-]/g, '')
  if (!/^\+?\d{7,15}$/.test(receiver_phone)) {
    throw new AppError(400, 40000, '请填写可联系的手机号或座机号')
  }
  const address = {
    receiver_name: requireString(payload.receiver_name, 'receiver_name'),
    receiver_phone,
    region: requireString(payload.region, 'region'),
    detail_address: requireString(payload.detail_address, 'detail_address'),
    tag: typeof payload.tag === 'string' ? payload.tag.trim() : '',
    is_default: toBoolean(payload.is_default)
  }
  if (address.receiver_name.length > 50 || address.region.length > 100 ||
      address.detail_address.length > 200 || address.tag.length > 16) {
    throw new AppError(400, 40000, '收货信息过长，请精简后再保存')
  }
  return address
}

function requireMobilePhone(value, fieldName) {
  const phone = requireString(value, fieldName)

  if (!/^1\d{10}$/.test(phone)) {
    throw new AppError(400, 40000, `${fieldName} must be an 11-digit mobile number`)
  }

  return phone
}

function validateProfilePayload(payload) {
  return {
    nickname: requireString(payload.nickname, 'nickname'),
    phone: requireMobilePhone(payload.phone, 'phone'),
    avatar_url: requireString(payload.avatar_url, 'avatar_url')
  }
}

function validatePetPayload(payload) {
  const weight = validateWeight(payload.weight)
  const birthday = payload.birthday ? requireDateString(payload.birthday, 'birthday') : ''
  if (birthday > getStoreDateTime().date) throw new AppError(400, 40000, '生日不能晚于今天')
  if (requireString(payload.name, 'name').length > 40) throw new AppError(400, 40000, '宠物昵称最多 40 字')

  return {
    name: requireString(payload.name, 'name'),
    type: requireEnum(payload.type, ['cat', 'dog'], 'type'),
    breed: requireString(payload.breed, 'breed'),
    gender: requireEnum(payload.gender, ['male', 'female'], 'gender'),
    birthday,
    weight,
    neutered: toBoolean(payload.neutered),
    allergies: requireStringArray(payload.allergies, 'allergies'),
    preferences: requireStringArray(payload.preferences, 'preferences'),
    avatar_url: requireString(payload.avatar_url, 'avatar_url'),
    color: requireString(payload.color, 'color')
  }
}

function mapProfile(db, userId, user) {
  return {
    id: user.id,
    revision: user.profile_revision,
    nickname: user.nickname,
    phone: user.phone,
    avatar_url: user.avatar_url,
    member_level: user.member_level,
    points: user.points,
    join_date: user.created_at.slice(0, 7),
    care: careSummary(db, userId),
    support_answers: db.prepare("SELECT COUNT(*) AS n FROM support_threads WHERE user_id=? AND status='answered'").get(userId).n,
    coupon_count: getAvailableCouponCount(db, userId),
    pet_count: listPetsByUserId(db, userId).length,
    ...memberActivity(db, userId)
  }
}

export function getProfile(db, userId) {
  const user = findUserById(db, userId)
  if (!user) {
    throw new AppError(404, 40400, 'user not found')
  }

  return mapProfile(db, userId, user)
}

export function updateUserProfile(db, userId, payload = {}) {
  return db.transaction(() => {
    const current = findUserById(db, userId)
    if (!current) throw new AppError(404, 40400, '用户不存在')
    if (payload.revision !== undefined && payload.revision !== current.profile_revision) {
      throw new AppError(409, 40900, '资料已在其他页面更新，请查看最新资料后再修改')
    }
    const profile = validateProfilePayload(payload)
    if (profile.nickname.length > 40) throw new AppError(400, 40000, '昵称最多 40 字')
    updateUser(db, { id: userId, ...profile, updated_at: now() })
    return getProfile(db, userId)
  }).immediate()
}

export function choosePreferredPet(db, userId, { pet_id, previous } = {}) {
  return db.transaction(() => {
    const current = preferredPet(db, userId)
    if (pet_id === current?.id && current) return current
    if (previous !== (current?.id ?? null)) throw new AppError(409, 40900, '常用宠物已变更，请刷新档案后再试')
    if (pet_id === null) {
      db.prepare('DELETE FROM pet_preferences WHERE user_id=?').run(userId)
      return null
    }
    if (typeof pet_id !== 'string' || !findPetById(db, userId, pet_id)) {
      throw new AppError(404, 40400, '宠物不存在或已归档，请刷新档案')
    }
    db.prepare(`INSERT INTO pet_preferences(user_id, pet_id) VALUES (?, ?)
      ON CONFLICT(user_id) DO UPDATE SET pet_id=excluded.pet_id`).run(userId, pet_id)
    return preferredPet(db, userId)
  }).immediate()
}

export function getAddresses(db, userId) {
  return listAddressesByUserId(db, userId).map(mapAddress)
}

export function createUserAddress(db, userId, payload) {
  const address = validateAddressPayload(payload)
  return db.transaction(() => {
    const isDefault = address.is_default || !listAddressesByUserId(db, userId).some(row => row.is_default)
    if (isDefault) clearDefaultAddresses(db, userId)
    const timestamp = now()
    const record = {
      id: `addr_${randomUUID()}`,
      user_id: userId,
      ...address,
      is_default: Number(isDefault),
      created_at: timestamp,
      updated_at: timestamp
    }
    createAddress(db, record)
    return mapAddress(record)
  }).immediate()
}

// Optional for older clients. A revision also changes when another address becomes the default.
function currentAddress(db, userId, addressId, revision) {
  const address = findAddressById(db, userId, addressId)
  if (!address) throw new AppError(404, 40400, '地址不存在或已删除')
  if (revision !== undefined && address.revision !== revision) {
    throw new AppError(409, 40900, '地址已在其他页面修改，请刷新后再操作')
  }
  return address
}

export function updateUserAddress(db, userId, addressId, payload) {
  return db.transaction(() => {
    const previous = currentAddress(db, userId, addressId, payload.revision)
    const address = validateAddressPayload(payload)
    const makeDefault = address.is_default || Boolean(previous.is_default)
    if (makeDefault) clearDefaultAddresses(db, userId, addressId)
    updateAddress(db, {
      ...previous,
      ...address,
      is_default: Number(makeDefault),
      updated_at: now()
    })
    return mapAddress(findAddressById(db, userId, addressId))
  }).immediate()
}

export function deleteUserAddress(db, userId, addressId, revision) {
  return db.transaction(() => {
    const address = currentAddress(db, userId, addressId, revision)
    deleteAddress(db, userId, addressId)
    if (address.is_default) {
      const next = listAddressesByUserId(db, userId)[0]
      if (next) updateAddress(db, { ...next, is_default: 1, updated_at: now() })
    }
    return { id: addressId }
  }).immediate()
}

export function getPets(db, userId, archived = false) {
  return listPetsByUserId(db, userId, archived).map(mapPet)
}

function validateWeight(value) {
  if (!['string', 'number'].includes(typeof value) || !Number.isFinite(Number(value)) || Number(value) <= 0) {
    throw new AppError(400, 40000, '请填写大于零的体重')
  }
  return Number(value)
}

function currentPet(db, userId, petId, revision, archived = false) {
  const pet = findPetById(db, userId, petId, archived)
  if (!pet) throw new AppError(404, 40400, '档案已移除或归档，请刷新后查看')
  if (revision !== undefined && revision !== pet.revision) {
    throw new AppError(409, 40900, '档案有新变化，请刷新后再操作')
  }
  return pet
}

function petRecord(pet) {
  return {
    ...pet,
    neutered: Number(pet.neutered),
    allergies_json: JSON.stringify(pet.allergies),
    preferences_json: JSON.stringify(pet.preferences),
    updated_at: now()
  }
}

export function createUserPet(db, userId, payload) {
  const record = {
    id: `pet_${randomUUID()}`,
    user_id: userId,
    ...petRecord(validatePetPayload(payload)),
    created_at: now()
  }
  return db.transaction(() => {
    createPet(db, record)
    saveWeight(db, record.id, getStoreDateTime().date, record.weight, true)
    return mapPet(record)
  }).immediate()
}

export function updateUserPet(db, userId, petId, payload) {
  return db.transaction(() => {
    const pet = currentPet(db, userId, petId, payload.revision)
    const record = petRecord(validatePetPayload(payload))
    const first = db.prepare('SELECT MIN(measured_on) AS date FROM pet_weights WHERE pet_id=?').get(petId)
    if (first.date && record.birthday > first.date) throw new AppError(400, 40000, '生日不能晚于首条体重记录')
    updatePet(db, { ...pet, ...record })
    if (pet.weight !== record.weight) saveWeight(db, petId, getStoreDateTime().date, record.weight, true)
    return mapPet(findPetById(db, userId, petId))
  }).immediate()
}

export function getJournal(db, userId, petId, before) {
  if (before !== undefined) requireDateString(before, 'before')
  const pet = currentPet(db, userId, petId)
  const today = getStoreDateTime().date
  const weightPlans = db.prepare(
    "SELECT id, revision, title FROM care_plans WHERE pet_id=? AND kind='weigh' AND due_on<=? ORDER BY due_on, id"
  ).all(petId, today)
  return { revision: pet.revision, today, weightPlans, ...petActivity(db, userId, petId, before) }
}

export function recordWeight(db, userId, petId, payload) {
  return db.transaction(() => {
    const pet = currentPet(db, userId, petId, payload.revision)
    const weight = validateWeight(payload.weight)
    const date = requireDateString(payload.date, 'date')
    const today = getStoreDateTime().date
    if (date > today || date < pet.birthday) {
      throw new AppError(400, 40000, '记录日期须在出生日期与今天之间')
    }
    const prior = db.prepare('SELECT weight FROM pet_weights WHERE pet_id=? AND measured_on=?').get(petId, date)
    if ((prior?.weight ?? null) !== (payload.previous ?? null)) {
      throw new AppError(409, 40900, '当天已有记录，刷新后再确认修改')
    }
    saveWeight(db, petId, date, weight)
    completeWeightPlans(db, userId, petId, payload.complete ?? [], date, today)
    // Only today's measurement can supersede an undated legacy weight.
    const current = date >= (pet.weight_date || today)
    db.prepare('UPDATE pets SET weight=?, weight_date=?, updated_at=?, revision=revision+1 WHERE id=? AND user_id=?')
      .run(current ? weight : pet.weight, current ? date : pet.weight_date, now(), petId, userId)
    return { item: mapPet(findPetById(db, userId, petId)), journal: getJournal(db, userId, petId) }
  }).immediate()
}

export function archiveUserPet(db, userId, petId, payload) {
  if (typeof payload.archived !== 'boolean') throw new AppError(400, 40000, '请选择档案状态')
  return db.transaction(() => {
    currentPet(db, userId, petId, payload.revision, !payload.archived)
    if (payload.archived && petActivity(db, userId, petId).counts.pending) {
      throw new AppError(409, 40900, '还有待服务的预约，完成或取消后可归档')
    }
    db.prepare('UPDATE pets SET archived=?, revision=revision+1 WHERE id=? AND user_id=?')
      .run(Number(payload.archived), petId, userId)
    return mapPet(findPetById(db, userId, petId, payload.archived))
  }).immediate()
}

export function deleteUserPet(db, userId, petId, revision) {
  return db.transaction(() => {
    currentPet(db, userId, petId, revision)
    const { counts } = petActivity(db, userId, petId)
    if (counts.total) {
      throw new AppError(409, 40900, '该宠物有关联预约，请保留档案或归档')
    }
    if (counts.care) {
      throw new AppError(409, 40900, '还有照护计划或记录，请先归档，或在养宠日历中删除关联计划')
    }
    deletePet(db, userId, petId)
    return { id: petId }
  }).immediate()
}
