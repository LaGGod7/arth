import { createRateLimiter } from "@/lib/security/rate-limit";

/** One limiter per kind of action, keyed by the signed-in user id. */
export const previewLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
export const saveLimiter = createRateLimiter({ limit: 20, windowMs: 60 * 60_000 });
export const demoLimiter = createRateLimiter({ limit: 5, windowMs: 60 * 60_000 });
export const mutateLimiter = createRateLimiter({ limit: 60, windowMs: 60 * 60_000 });
export const exportLimiter = createRateLimiter({ limit: 20, windowMs: 60 * 60_000 });
