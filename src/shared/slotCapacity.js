export const MAX_CAPACITY = 9999

export function freeSeats(capacity, used = 0, held = 0) {
  return Math.max(0, capacity - used - held)
}

// The same rule selects eligible shifts, previews the increase and sets the server target.
export function demandCapacity(slot, maxExtra) {
  const { capacity, used, held = 0, waiting = 0 } = slot
  if (!slot.enabled || slot.started || !capacity || capacity >= MAX_CAPACITY || !waiting) return capacity
  if (capacity < used + held) return capacity
  const demand = Math.max(0, waiting - freeSeats(capacity, used, held))
  return Math.min(MAX_CAPACITY, capacity + Math.min(maxExtra, demand))
}
