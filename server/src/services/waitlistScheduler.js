import { reconcileWaitlist } from './bookingWaitlist.js'

export const WAITLIST_SWEEP_MS = 30 * 1000

export function startWaitlistScheduler(db, intervalMs = WAITLIST_SWEEP_MS) {
  let running = false
  const sweep = () => {
    if (running || !db.open) return
    running = true
    try {
      reconcileWaitlist(db)
    } catch (error) {
      console.error('Waitlist reconciliation failed:', error)
    } finally {
      running = false
    }
  }
  sweep()
  const timer = setInterval(sweep, intervalMs)
  timer.unref?.()
  return () => clearInterval(timer)
}
