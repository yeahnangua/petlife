import { buildStoreDates } from '@/lib/storeTime'

function calculateAgeLabel(birthday) {
  if (!birthday) {
    return ''
  }

  const birthDate = new Date(birthday)

  if (Number.isNaN(birthDate.getTime())) {
    return ''
  }

  const today = new Date(buildStoreDates(1)[0].date)
  let years = today.getUTCFullYear() - birthDate.getUTCFullYear()
  let months = today.getUTCMonth() - birthDate.getUTCMonth()

  if (today.getUTCDate() < birthDate.getUTCDate()) {
    months -= 1
  }

  if (months < 0) {
    years -= 1
    months += 12
  }

  if (years < 0) {
    return ''
  }

  if (years === 0) {
    return `${Math.max(months, 0)}月`
  }

  return `${years}岁 ${Math.max(months, 0)}月`
}

export function adaptProfile(profile = {}) {
  return {
    id: profile.id,
    revision: profile.revision,
    nickname: profile.nickname,
    avatar: profile.avatar_url,
    phone: profile.phone,
    level: profile.member_level,
    joinDate: profile.join_date,
    points: profile.points ?? 0,
    couponCount: profile.coupon_count ?? 0,
    care: profile.care,
    visit: profile.next_visit,
    pickup: profile.ready_pickup,
    supportAnswers: profile.support_answers ?? 0,
    recentSavings: profile.recent_savings || [],
    stats: {
      orderCount: profile.stats?.order_count ?? 0,
      serviceCount: profile.stats?.service_count ?? 0,
      savedAmount: profile.stats?.saved_amount ?? 0,
      productSavings: profile.stats?.product_savings ?? 0,
      serviceSavings: profile.stats?.service_savings ?? 0,
      pendingPreparation: profile.stats?.pending_preparation ?? 0,
      readyForPickup: profile.stats?.ready_for_pickup ?? 0,
      pendingShipment: profile.stats?.pending_shipment ?? 0,
      pendingReceipt: profile.stats?.pending_receipt ?? 0,
      pendingService: profile.stats?.pending_service ?? 0
    }
  }
}

export function adaptAddress(item = {}) {
  return {
    id: item.id,
    revision: item.revision,
    name: item.receiver_name,
    phone: item.receiver_phone,
    region: item.region,
    detail: item.detail_address,
    tag: item.tag,
    isDefault: Boolean(item.is_default),
    displayAddress: [item.region, item.detail_address].filter(Boolean).join(' ')
  }
}

export function adaptPet(item = {}) {
  return {
    id: item.id,
    name: item.name,
    revision: item.revision,
    type: item.type,
    breed: item.breed,
    gender: item.gender,
    birthday: item.birthday,
    age: calculateAgeLabel(item.birthday),
    weight: item.weight,
    neutered: Boolean(item.neutered),
    allergies: Array.isArray(item.allergies) ? item.allergies : [],
    preferences: Array.isArray(item.preferences) ? item.preferences : [],
    avatar: item.avatar_url,
    color: item.color
  }
}
