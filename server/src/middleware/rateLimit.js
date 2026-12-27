import { AppError } from '../utils/appError.js'

// One instance per protected route. Fixed windows are inserted in expiry order.
// New identities share one overflow budget when all dedicated slots are busy.
export function createRateLimiter({ windowMs = 60_000, max, capacity = 2048, clock = () => performance.now() }) {
  const buckets = new Map()
  let overflow

  return (req, res, next) => {
    const now = clock()
    for (const [id, bucket] of buckets) {
      if (bucket.resetAt > now) break
      buckets.delete(id)
    }
    const identity = req.ip || 'unknown'
    let bucket = buckets.get(identity)
    if (!bucket) {
      if (buckets.size < capacity) {
        bucket = { count: 0, resetAt: now + windowMs }
        buckets.set(identity, bucket)
      } else {
        if (!overflow || overflow.resetAt <= now) overflow = { count: 0, resetAt: now + windowMs }
        bucket = overflow
      }
    }

    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
    const limited = bucket.count >= max
    if (!limited) bucket.count++
    res.set({
      'RateLimit-Limit': String(max),
      'RateLimit-Remaining': String(max - bucket.count),
      'RateLimit-Reset': String(retryAfter)
    })
    if (limited) {
      res.set('Retry-After', String(retryAfter))
      return next(new AppError(429, 42900, `请求过于频繁，请在 ${retryAfter} 秒后重试`, { retry_after: retryAfter }))
    }
    next()
  }
}
