import { buildStoreDates } from './storeTime'

export const periods = [
  { id: '', label: '全天' },
  { id: 'morning', label: '上午' },
  { id: 'afternoon', label: '下午' },
  { id: 'evening', label: '晚间' }
]

function periodOf(start) {
  return start < '12:00' ? 'morning' : start < '18:00' ? 'afternoon' : 'evening'
}

export function openingDays(calendar, branch, period) {
  if (!calendar?.dates.length) return []
  const days = buildStoreDates(calendar.dates.length, Date.parse(calendar.dates[0] + 'T00:00:00+08:00'))
  const branches = calendar.stores.filter(store => !branch || store.id === branch)
  return days.map((day, index) => {
    const stores = branches.map(store => {
      const openings = (store.days[index] || []).filter(slot => slot.remaining > 0 && (!period || periodOf(slot.start) === period))
      return { ...store, openings, seats: openings.reduce((n, slot) => n + slot.remaining, 0) }
    }).sort((a, b) => (a.openings[0]?.start || '99').localeCompare(b.openings[0]?.start || '99'))
    const seats = stores.reduce((n, store) => n + store.seats, 0)
    const slots = stores.reduce((n, store) => n + store.openings.length, 0)
    return { ...day, stores, seats, slots }
  })
}

export function selection(query) {
  const text = key => typeof query[key] === 'string' && query[key] ? query[key] : undefined
  return { store: text('store'), date: text('date'), slot: text('slot'), start: text('start') }
}

// Slot IDs can be reused after a change to a branch's schedule. Always
// check the original wall-clock time too when the link supplied one.
export function sameOpening(requested, store, date, slot) {
  return Boolean(slot && requested.store === store && requested.date === date &&
    requested.slot === slot.id && (!requested.start || requested.start === slot.start))
}
