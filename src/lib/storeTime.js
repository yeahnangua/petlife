// Store times are UTC+8. Use UTC accessors on the shifted clock so that a
// customer's device time zone and daylight saving changes cannot move a day.
const offset = 8 * 3600000

export function formatStoreTime(utc) {
  if (!utc) return ''
  const instant = Date.parse(utc.replace(' ', 'T') + 'Z')
  if (!Number.isFinite(instant)) return ''
  return new Date(instant + offset).toISOString().slice(0, 19).replace('T', ' ')
}
