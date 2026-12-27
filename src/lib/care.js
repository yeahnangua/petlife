export const kinds = {
  groom: { label: '清洁', icon: 'bath', suggestion: '梳毛' },
  weigh: { label: '体重', icon: 'scale', suggestion: '记录体重' },
  play: { label: '陪伴', icon: 'ball', suggestion: '一起玩耍' },
  restock: { label: '补货', icon: 'box', suggestion: '补充口粮' },
  other: { label: '其他', icon: 'paw', suggestion: '' }
}

// Work in whole civil days. The server supplies today's date in store time.
export function dayOffset(day, n) {
  return new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
}

export function monthOffset(day, n) {
  const date = new Date(day + 'T00:00:00Z')
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + n + 1, 0))
  last.setUTCDate(Math.min(date.getUTCDate(), last.getUTCDate()))
  return last.toISOString().slice(0, 10)
}

export function validDay(day) {
  if (typeof day !== 'string' || !/^(19|20|21)\d\d-\d\d-\d\d$/.test(day)) return false
  return Number.isFinite(Date.parse(day)) && dayOffset(day, 0) === day
}

export function dayLabel(day) {
  return Number(day.slice(5, 7)) + '月' + Number(day.slice(8)) + '日'
}

export function weekIndex(day) {
  return (new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7
}

export function calendarGrid(day, compact) {
  const first = day.slice(0, 8) + '01'
  const count = Number(dayOffset(monthOffset(first, 1), -1).slice(-2))
  const start = compact ? day : first
  const days = compact ? 7 : Math.ceil((weekIndex(first) + count) / 7) * 7
  const monday = dayOffset(start, -weekIndex(start))
  return Array.from({ length: days }, (_, i) => dayOffset(monday, i))
}

export function birthdays(pets, year) {
  return pets.filter(p => validDay(p.birthday) && year >= Number(p.birthday.slice(0, 4))).map(pet => {
    const due = year + pet.birthday.slice(4)
    const age = year - Number(pet.birthday.slice(0, 4))
    return {
      id: 'birthday-' + pet.id + '-' + year, pet_id: pet.id, kind: 'birthday',
      due_on: validDay(due) ? due : year + '-02-28',
      title: age ? age + ' 岁生日' : '出生啦'
    }
  })
}

export function repeatLabel(days) {
  return ({ 0: '仅一次', 1: '每天', 7: '每周' })[days] || '每 ' + days + ' 天'
}
