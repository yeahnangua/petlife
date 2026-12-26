// Storage can be disabled in private browsing and embedded WebViews.
export function readList(key, max) {
  try {
    const items = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(items)) {
      return [...new Set(items.filter(value => typeof value === 'string' && value && value.length <= 128))].slice(0, max)
    }
  } catch { /* use the in-memory list */ }
  return []
}

export function writeList(key, items) {
  try {
    if (items.length) localStorage.setItem(key, JSON.stringify(items))
    else localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
