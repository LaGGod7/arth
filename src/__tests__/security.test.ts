import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { business, consentGrant } = vi.hoisted(() => ({
  business: { findFirst: vi.fn() },
  consentGrant: { findFirst: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: { business, consentGrant } }));

import { BusinessNotFoundError, hasActiveConsent, requireOwnedBusiness } from "@/lib/cashflow/access";
import { escapeCsvCell, toCsv } from "@/lib/security/csv-safe";
import { Pseudonymizer, scrubIdentifiers } from "@/lib/security/pseudonymize";
import { createRateLimiter } from "@/lib/security/rate-limit";
import { cleanDisplayName, validateStatementUpload } from "@/lib/security/upload";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);

describe("rate limiter", () => {
  it("blocks after the limit and recovers when the window passes", () => {
    let now = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => now });
    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("a").allowed).toBe(true);
    const blocked = limiter.check("a");
    expect(blocked).toMatchObject({ allowed: false, remaining: 0 });
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
    expect(limiter.check("b").allowed).toBe(true);
    now = 1001;
    expect(limiter.check("a").allowed).toBe(true);
  });
});

describe("upload validation", () => {
  it("accepts real CSV, PDF, PNG and JPEG content", () => {
    expect(validateStatementUpload({ name: "s.csv", mimeType: "text/csv", bytes: text("Date,Narration\n1,2") })).toMatchObject({ ok: true, kind: "csv" });
    expect(validateStatementUpload({ name: "s.pdf", mimeType: "application/pdf", bytes: text("%PDF-1.7 ...") })).toMatchObject({ ok: true, kind: "pdf" });
    expect(validateStatementUpload({ name: "s.png", mimeType: "image/png", bytes: bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0) })).toMatchObject({ ok: true, kind: "image", mimeType: "image/png" });
    expect(validateStatementUpload({ name: "s.jpg", mimeType: "", bytes: bytes(0xff, 0xd8, 0xff, 0xe0) })).toMatchObject({ ok: true, mimeType: "image/jpeg" });
  });

  it("rejects disguised and dangerous files", () => {
    const exe = bytes(0x4d, 0x5a, 0x90, 0);
    expect(validateStatementUpload({ name: "statement.csv", mimeType: "text/csv", bytes: exe }).ok).toBe(false);
    expect(validateStatementUpload({ name: "a.csv", mimeType: "text/csv", bytes: bytes(0x50, 0x4b, 0x03, 0x04, 1, 2) }).ok).toBe(false);
    expect(validateStatementUpload({ name: "a.pdf", mimeType: "text/csv", bytes: text("%PDF-1.4") }).ok).toBe(false);
    expect(validateStatementUpload({ name: "a.csv", mimeType: "text/html", bytes: text("<script>x</script>") }).ok).toBe(false);
    expect(validateStatementUpload({ name: "a.csv", mimeType: "text/csv", bytes: new Uint8Array(0) }).ok).toBe(false);
  });

  it("enforces size limits", () => {
    expect(validateStatementUpload({ name: "big.csv", mimeType: "text/csv", bytes: new Uint8Array(2 * 1024 * 1024 + 1).fill(97) }).ok).toBe(false);
  });

  it("cleans file names", () => {
    expect(cleanDisplayName("..\\..\\etc/passwd<script>.csv")).toBe("passwdscript.csv");
    expect(cleanDisplayName("")).toBe("statement");
  });
});

describe("csv export safety", () => {
  it("neutralises formulas and quotes awkward text", () => {
    expect(escapeCsvCell("=HYPERLINK(\"http://evil\")")).toBe("\"'=HYPERLINK(\"\"http://evil\"\")\"");
    expect(escapeCsvCell("+91 98765")).toBe("'+91 98765");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCsvCell("plain, text")).toBe('"plain, text"');
    expect(escapeCsvCell(-500)).toBe("-500");
    expect(toCsv([["a", "=1"], [1, null]])).toBe("a,'=1\r\n1,");
  });
});

describe("pseudonymisation", () => {
  it("replaces payer names with stable aliases and strips identifiers", () => {
    const p = new Pseudonymizer();
    const one = p.clean("UPI/CR/412345678901/RAVI PATIL/ravi.patil@ybl/Payment", "RAVI PATIL");
    expect(one).not.toMatch(/RAVI|PATIL|ybl|412345678901/i);
    expect(one).toContain("Payer 1");
    expect(p.alias("ravi patil")).toBe("Payer 1");
    expect(p.alias("Someone Else")).toBe("Payer 2");
    expect(p.original("Payer 2")).toBe("SOMEONE ELSE");
  });

  it("removes phone numbers, accounts and emails but keeps dates and small amounts", () => {
    const out = scrubIdentifiers("Paid 9876543210 acct 1234 5678 9012 to a@b.com on 2026-06-01 amount 450");
    expect(out).toBe("Paid [number] acct [number] to [email] on 2026-06-01 amount 450");
  });
});

describe("business access", () => {
  beforeEach(() => {
    business.findFirst.mockReset();
    consentGrant.findFirst.mockReset();
  });

  it("looks up by owner and id together, so another user's business is simply not found", async () => {
    business.findFirst.mockResolvedValue(null);
    await expect(requireOwnedBusiness("user-1", "biz-9")).rejects.toBeInstanceOf(BusinessNotFoundError);
    expect(business.findFirst).toHaveBeenCalledWith({ where: { id: "biz-9", ownerId: "user-1" } });
    await expect(requireOwnedBusiness("", "biz-9")).rejects.toBeInstanceOf(BusinessNotFoundError);
  });

  it("returns the business to its owner", async () => {
    business.findFirst.mockResolvedValue({ id: "biz-1", ownerId: "user-1" });
    await expect(requireOwnedBusiness("user-1", "biz-1")).resolves.toMatchObject({ id: "biz-1" });
  });

  it("accepts only a live grant for this recipient and scope", async () => {
    consentGrant.findFirst.mockResolvedValue({ id: "c1" });
    const now = new Date("2026-12-03T00:00:00Z");
    expect(await hasActiveConsent({ businessId: "b", recipient: "lender-file", scope: "cashflow-summary", now })).toBe(true);
    expect(consentGrant.findFirst).toHaveBeenCalledWith({
      where: { businessId: "b", recipient: "lender-file", scopes: { has: "cashflow-summary" }, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    consentGrant.findFirst.mockResolvedValue(null);
    expect(await hasActiveConsent({ businessId: "b", recipient: "x", scope: "y" })).toBe(false);
  });
});
