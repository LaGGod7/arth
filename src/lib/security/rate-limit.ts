/**
 * Sliding-window rate limiter. State lives in this server instance's memory, which is right for one
 * server and a good first line of defence on serverless. For several instances, back it with a shared
 * store (Redis or the database) behind the same interface.
 */
export interface RateLimiterOptions {
  limit: number;
  windowMs: number;
  now?: () => number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

const MAX_KEYS = 10_000;

export function createRateLimiter({ limit, windowMs, now = Date.now }: RateLimiterOptions) {
  const hits = new Map<string, number[]>();

  function prune(current: number) {
    for (const [key, times] of hits) {
      const fresh = times.filter((t) => current - t < windowMs);
      if (fresh.length) hits.set(key, fresh);
      else hits.delete(key);
    }
  }

  return {
    check(key: string): RateLimitResult {
      const current = now();
      if (hits.size > MAX_KEYS) prune(current);
      const times = (hits.get(key) ?? []).filter((t) => current - t < windowMs);
      if (times.length >= limit) {
        hits.set(key, times);
        return { allowed: false, remaining: 0, retryAfterMs: Math.max(0, windowMs - (current - times[0])) };
      }
      times.push(current);
      hits.set(key, times);
      return { allowed: true, remaining: limit - times.length, retryAfterMs: 0 };
    },
  };
}
