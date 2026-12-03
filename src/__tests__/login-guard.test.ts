import { describe, expect, it } from "vitest";

import { buildCsp, cspHeader } from "@/lib/security/csp";
import { clientIp, createLoginGuard } from "@/lib/security/login-guard";

function setup() {
  let t = 1_000_000;
  const guard = createLoginGuard({ maxFailures: 3, windowMs: 60_000, lockMs: 120_000, ipAttempts: 5, now: () => t });
  return { guard, advance: (ms: number) => { t += ms; } };
}

describe("login guard", () => {
  it("locks an account after repeated wrong passwords, then lets it back in", () => {
    const { guard, advance } = setup();
    for (let i = 0; i < 3; i++) { expect(guard.check("a@x.in", `10.0.0.${i}`).allowed).toBe(true); guard.recordFailure("a@x.in"); }
    const locked = guard.check("a@x.in", "10.0.0.9");
    expect(locked.allowed).toBe(false);
    expect(locked.retryAfterMs).toBeGreaterThan(0);
    advance(121_000);
    expect(guard.check("a@x.in", "10.0.0.9").allowed).toBe(true);
  });
  it("a success clears earlier failures", () => {
    const { guard } = setup();
    guard.recordFailure("a@x.in"); guard.recordFailure("a@x.in");
    guard.recordSuccess("a@x.in");
    guard.recordFailure("a@x.in"); guard.recordFailure("a@x.in");
    expect(guard.check("a@x.in", "1.1.1.1").allowed).toBe(true);
  });
  it("one account's lock does not affect another", () => {
    const { guard } = setup();
    for (let i = 0; i < 3; i++) guard.recordFailure("a@x.in");
    expect(guard.check("a@x.in", "1.1.1.1").allowed).toBe(false);
    expect(guard.check("b@x.in", "1.1.1.2").allowed).toBe(true);
  });
  it("limits one address that tries many accounts", () => {
    const { guard } = setup();
    for (let i = 0; i < 5; i++) expect(guard.check(`u${i}@x.in`, "9.9.9.9").allowed).toBe(true);
    expect(guard.check("u6@x.in", "9.9.9.9").allowed).toBe(false);
    expect(guard.check("u6@x.in", "8.8.8.8").allowed).toBe(true);
  });
  it("peek gives the same answer without using up attempts", () => {
    const { guard } = setup();
    for (let i = 0; i < 20; i++) expect(guard.peek("a@x.in", "7.7.7.7").allowed).toBe(true);
    for (let i = 0; i < 5; i++) expect(guard.check("a@x.in", "7.7.7.7").allowed).toBe(true);
    expect(guard.peek("a@x.in", "7.7.7.7").allowed).toBe(false);
  });
  it("failures outside the window are forgotten", () => {
    const { guard, advance } = setup();
    guard.recordFailure("a@x.in"); guard.recordFailure("a@x.in");
    advance(61_000);
    guard.recordFailure("a@x.in");
    expect(guard.check("a@x.in", "1.1.1.1").allowed).toBe(true);
  });
});

describe("client address", () => {
  const h = (v: string | null) => ({ get: (n: string) => (n === "x-forwarded-for" ? v : null) });
  it("takes the first forwarded address and strips anything odd", () => {
    expect(clientIp(h("203.0.113.5, 10.0.0.1"))).toBe("203.0.113.5");
    expect(clientIp(h("<script>1.2.3.4"))).toBe("unknown");
    expect(clientIp(h("2001:db8::1"))).toBe("2001:db8::1");
    expect(clientIp(h(null))).toBe("unknown");
    expect(clientIp(undefined)).toBe("unknown");
    expect(clientIp(h("1".repeat(500)))).toBe("unknown");
  });
});

describe("content security policy", () => {
  const prod = buildCsp();
  it("blocks plugins, framing, foreign forms and foreign connections", () => {
    for (const d of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'", "base-uri 'self'", "connect-src 'self'", "upgrade-insecure-requests"]) expect(prod).toContain(d);
  });
  it("allows only the outside image hosts the app uses, and no eval in production", () => {
    expect(prod).toContain("https://*.tile.openstreetmap.org");
    expect(prod).toContain("https://res.cloudinary.com");
    expect(prod).not.toContain("unsafe-eval");
    expect(prod).not.toMatch(/script-src[^;]*\*/);
  });
  it("is relaxed only for development", () => {
    expect(buildCsp({ dev: true })).toContain("'unsafe-eval'");
    expect(buildCsp({ dev: true })).not.toContain("upgrade-insecure-requests");
  });
  it("can be switched to report-only for a new deployment", () => {
    expect(cspHeader({ NODE_ENV: "production" }).key).toBe("Content-Security-Policy");
    expect(cspHeader({ NODE_ENV: "production", CSP_REPORT_ONLY: "true" }).key).toBe("Content-Security-Policy-Report-Only");
  });
});
