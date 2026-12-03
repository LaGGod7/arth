/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from "vitest";

import { RETENTION_DAYS, runRetention, type RetentionDb } from "@/lib/retention";

const DAY = 86_400_000;
const now = new Date("2026-12-04T00:00:00Z");

function fakeDb() {
  const calls: Record<string, unknown[]> = { agentAction: [], consentGrant: [], consentAccessLog: [], aiCacheEntry: [] };
  const make = (name: string, count: number) => ({ deleteMany: vi.fn(async ({ where }: { where: unknown }) => { calls[name].push(where); return { count }; }) });
  const db: RetentionDb = { agentAction: make("agentAction", 2), consentGrant: make("consentGrant", 3), consentAccessLog: make("consentAccessLog", 4), aiCacheEntry: make("aiCacheEntry", 5) };
  return { db, calls };
}

describe("retention", () => {
  it("deletes only records older than their period and reports counts", async () => {
    const { db, calls } = fakeDb();
    const result = await runRetention(db, now);
    expect(result).toEqual({ agentActions: 4, consents: 3, accessLogs: 4, aiCache: 5 });
    const days = (where: any, key: string) => Math.round((now.getTime() - where[key].lt.getTime()) / DAY);
    const [done, open] = calls.agentAction as any[];
    expect(done.status).toEqual({ not: "PROPOSED" });
    expect(days(done, "proposedAt")).toBe(RETENTION_DAYS.agentActionDone);
    expect(open.status).toBe("PROPOSED");
    expect(days(open, "proposedAt")).toBe(RETENTION_DAYS.agentActionUnanswered);
    expect(days((calls.consentAccessLog as any[])[0], "createdAt")).toBe(RETENTION_DAYS.accessLog);
    expect(days((calls.aiCacheEntry as any[])[0], "createdAt")).toBe(RETENTION_DAYS.aiCache);
  });
  it("never touches an active consent: only grants that ended long ago", async () => {
    const { db, calls } = fakeDb();
    await runRetention(db, now);
    const where = (calls.consentGrant as any[])[0];
    expect(where.OR).toHaveLength(2);
    for (const clause of where.OR) { const field = Object.values(clause)[0] as { lt: Date }; expect(now.getTime() - field.lt.getTime()).toBe(RETENTION_DAYS.consentAfterEnd * DAY); }
  });
});

describe("retention endpoint", () => {
  async function call(header: string | null, secret: string | undefined) {
    vi.resetModules();
    if (secret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = secret;
    vi.doMock("@/lib/prisma", () => ({ prisma: { agentAction: { deleteMany: async () => ({ count: 0 }) }, consentGrant: { deleteMany: async () => ({ count: 0 }) }, consentAccessLog: { deleteMany: async () => ({ count: 0 }) }, aiCacheEntry: { deleteMany: async () => ({ count: 0 }) } } }));
    const { GET } = await import("@/app/api/cron/retention/route");
    return GET(new Request("https://x.test/api/cron/retention", { headers: header ? { authorization: header } : {} }));
  }
  const secret = "a-long-random-secret-value";
  it("accepts only the exact bearer secret", async () => {
    expect((await call(`Bearer ${secret}`, secret)).status).toBe(200);
    expect((await call("Bearer wrong-secret-value-xx", secret)).status).toBe(401);
    expect((await call(null, secret)).status).toBe(401);
  });
  it("refuses everything when no strong secret is configured", async () => {
    expect((await call("Bearer undefined", undefined)).status).toBe(401);
    expect((await call("Bearer short", "short")).status).toBe(401);
  });
});
