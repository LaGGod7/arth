/**
 * Slows down password guessing. Two protections, both held in memory and shared across the server
 * (a globalThis singleton, so the sign-in route and the sign-in form action see the same counts):
 *  - an account is locked for a while after repeated wrong passwords, so guessing one person's password stalls;
 *  - one network address can only try so many times, so trying many accounts stalls too.
 * Locked and wrong attempts look identical to the caller, so the lock cannot be used to find which emails exist.
 * For several server instances, back the same interface with a shared store.
 */
export interface LoginGuardOptions {
  maxFailures: number;
  windowMs: number;
  lockMs: number;
  ipAttempts: number;
  now?: () => number;
}

export interface GuardResult {
  allowed: boolean;
  retryAfterMs: number;
}

const MAX_KEYS = 20_000;

export function createLoginGuard({ maxFailures, windowMs, lockMs, ipAttempts, now = Date.now }: LoginGuardOptions) {
  const failures = new Map<string, number[]>();
  const lockedUntil = new Map<string, number>();
  const ipHits = new Map<string, number[]>();

  const fresh = (times: number[] | undefined, current: number) => (times ?? []).filter((t) => current - t < windowMs);

  function prune(current: number) {
    for (const [k, t] of failures) { const f = fresh(t, current); if (f.length) failures.set(k, f); else failures.delete(k); }
    for (const [k, t] of ipHits) { const f = fresh(t, current); if (f.length) ipHits.set(k, f); else ipHits.delete(k); }
    for (const [k, until] of lockedUntil) if (until <= current) lockedUntil.delete(k);
  }

  return {
    /** Call before checking a password. Counts the attempt against the address. */
    check(account: string, ip: string): GuardResult {
      return evaluate(account, ip, true);
    },
    /** The same answer as `check`, without counting an attempt. For showing a message before the real sign-in. */
    peek(account: string, ip: string): GuardResult {
      return evaluate(account, ip, false);
    },
    recordFailure(account: string) {
      const current = now();
      const list = fresh(failures.get(account), current);
      list.push(current);
      failures.set(account, list);
      if (list.length >= maxFailures) {
        lockedUntil.set(account, current + lockMs);
        failures.delete(account);
      }
    },
    recordSuccess(account: string) {
      failures.delete(account);
      lockedUntil.delete(account);
    },
  };

  function evaluate(account: string, ip: string, count: boolean): GuardResult {
    {
      const current = now();
      if (failures.size + ipHits.size + lockedUntil.size > MAX_KEYS) prune(current);

      const until = lockedUntil.get(account);
      if (until && until > current) return { allowed: false, retryAfterMs: until - current };
      if (until) lockedUntil.delete(account);

      const hits = fresh(ipHits.get(ip), current);
      if (hits.length >= ipAttempts) {
        ipHits.set(ip, hits);
        return { allowed: false, retryAfterMs: Math.max(0, windowMs - (current - hits[0])) };
      }
      if (count) {
        hits.push(current);
        ipHits.set(ip, hits);
      }
      return { allowed: true, retryAfterMs: 0 };
    }
  }
}

type Guard = ReturnType<typeof createLoginGuard>;
const globalForGuard = globalThis as unknown as { __arthLoginGuard?: Guard };

export const loginGuard: Guard = (globalForGuard.__arthLoginGuard ??= createLoginGuard({
  maxFailures: 5,
  windowMs: 15 * 60_000,
  lockMs: 15 * 60_000,
  ipAttempts: 30,
}));

/** First address in X-Forwarded-For (set by the hosting platform), else "unknown". Anything that is not shaped like an address becomes "unknown". */
export function clientIp(headers: { get(name: string): string | null } | undefined): string {
  const raw = headers?.get("x-forwarded-for")?.split(",")[0]?.trim() || headers?.get("x-real-ip")?.trim() || "";
  return raw.length <= 45 && /^[0-9a-fA-F:.]+$/.test(raw) ? raw : "unknown";
}
