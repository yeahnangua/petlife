import { AppError } from '../utils/appError.js'

// The app is intentionally deployable as a single SQLite process. A small
// in-memory limiter protects expensive or credential-bearing endpoints without
// adding a service dependency. It resets when the process restarts.
export function createRateLimiter({ windowMs = 60_000, max = 30, key = request => request.ip || 'unknown' } = {}) {
  const buckets = new Map()

  return (req, res, next) => {
    const now = Date.now()
    const identity = String(key(req) || 'unknown').slice(0, 180)
    let bucket = buckets.get(identity)
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs }
      buckets.set(identity, bucket)
    }
    bucket.count += 1

    // Keep a bounded map when a public endpoint is scanned with many source
    // addresses. Expired buckets are cheap to discard during normal traffic.
    if (buckets.size > 2048) {
      for (const [candidate, value] of buckets) if (value.resetAt <= now) buckets.delete(candidate)
    }

    const remaining = Math.max(0, max - bucket.count)
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
    res.set({
      'RateLimit-Limit': String(max),
      'RateLimit-Remaining': String(remaining),
      'RateLimit-Reset': String(Math.ceil(bucket.resetAt / 1000))
    })
    if (bucket.count > max) {
      res.set('Retry-After', String(retryAfter))
      next(new AppError(429, 42900, '请求过于频繁，请稍后重试', { retry_after: retryAfter }))
      return
    }
    next()
  }
}
