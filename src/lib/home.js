// Public browsing and the home shelves use the same query parameters.
export const shelves = [
  { id: 'popular', name: '人气', filters: { sort: 'popular' } },
  { id: 'rating', name: '高评分', filters: { sort: 'rating', available: '1' } },
  { id: 'budget', name: '百元以内', filters: { sort: 'popular', available: '1', maxPrice: '100' } },
  { id: 'drops', name: '近 7 天降价', filters: { sort: 'popular', available: '1', drops: '1' } }
]

// Across branches, the first row in the response is not necessarily the
// earliest opening. Preserve the exact branch, date and slot on the link.
export function firstOpening(calendar, pet) {
  if (!calendar) return null
  for (const [i, date] of calendar.dates.entries()) {
    let first
    for (const store of calendar.stores) {
      for (const slot of store.days[i] || []) {
        if (slot.remaining > 0 && (!first || slot.start < first.slot.start)) first = { store, slot }
      }
    }
    if (first) {
      const { slot, store } = first
      return {
        time: (['今天', '明天'][i] || date.slice(5).replace('-', '/')) + ' ' + slot.start,
        store: store.name,
        to: { path: '/service', query: { pet, date, store: store.id, slot: slot.id, start: slot.start } }
      }
    }
  }
  return null
}
