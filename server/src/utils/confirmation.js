import { AppError } from './appError.js'

// Older clients do not submit a confirmation. If present, every field in the
// server projection must match. Never derive a price or a destination from it.
export function checkConfirmation(expected, current, message) {
  if (expected === undefined) return
  if (!expected || typeof expected !== 'object' || Array.isArray(expected) ||
      Object.entries(current).some(([key, value]) => expected[key] !== value)) {
    throw new AppError(409, 40910, message)
  }
}
