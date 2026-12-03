import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { consentGrant } = vi.hoisted(() => ({ consentGrant: { findFirst: vi.fn() } }));
vi.mock("@/lib/prisma", () => ({ prisma: { consentGrant, business: { findFirst: vi.fn() } } }));

import { getActiveConsent } from "@/lib/cashflow/access";
import { categorizeRows } from "@/lib/cashflow/categorize";
import { buildLenderFile, canonicalJson, verifyLenderFile, type LenderFile } from "@/lib/cashflow/lender-file";
import { createLenderPdf, pdfSafe } from "@/lib/cashflow/lender-pdf";
import { computeProfile } from "@/lib/cashflow/profile";
import { buildLoanReport } from "@/lib/cashflow/service";
import { SYNTHETIC_SHOPS, generateShopStatement } from "@/lib/cashflow/synthetic";

const rows = categorizeRows(generateShopStatement(SYNTHETIC_SHOPS[0]).rows);
const metrics = computeProfile(rows)!;
const loan = { amount: 200000, annualRatePercent: 11, months: 36 };
const now = new Date("2026-12-03T10:00:00Z");

function make(scopes: string[], name = "Lakshmi Kirana Store") {
  return buildLenderFile({
    now,
    business: { name, tradeType: "Grocery retail", city: "Hubballi", state: null },
    consent: { recipient: "Sample Bank, Main Branch", scopes, expiresAt: new Date("2027-01-02T00:00:00Z") },
    metrics,
    rows,
    loan,
    report: buildLoanReport(metrics, loan),
  });
}

function keys(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keys(v, out));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) { out.add(k); keys(v, out); }
  return out;
}

describe("lender file", () => {
  it("shares only the summary unless the owner allowed transactions", () => {
    const summary = make(["cashflow-summary"]);
    expect(summary.transactions).toBeUndefined();
    expect(summary.sharedWith).toBe("Sample Bank, Main Branch");
    expect(make(["cashflow-summary", "transactions"]).transactions).toHaveLength(rows.length);
  });

  it("removes account and phone numbers from shared transactions", () => {
    const withTx = make(["transactions"]);
    expect(withTx.transactions!.every((t) => !/\d{9,}/.test(t.description))).toBe(true);
    expect(withTx.transactions!.some((t) => t.description.includes("[number]"))).toBe(true);
  });

  it("detects any change to a figure", () => {
    const file = make(["cashflow-summary"]);
    expect(verifyLenderFile(file)).toBe(true);
    const edited: LenderFile = { ...file, summary: { ...file.summary, avgMonthlyNet: file.summary.avgMonthlyNet + 1 } };
    expect(verifyLenderFile(edited)).toBe(false);
    const roundTrip = JSON.parse(canonicalJson(file)) as LenderFile;
    expect(verifyLenderFile(roundTrip)).toBe(true);
    expect(make(["cashflow-summary"]).integrity.hash).toBe(file.integrity.hash);
  });

  it("carries no personal attributes at all", () => {
    const names = [...keys(make(["cashflow-summary", "transactions"]))].join(" ").toLowerCase();
    for (const word of ["gender", "caste", "religion", "age", "pin", "email", "phone", "aadhaar", "pan"]) {
      expect(new RegExp(`\\b${word}\\b`).test(names), word).toBe(false);
    }
  });

  it("matches the numbers on screen", () => {
    const file = make(["cashflow-summary"]);
    expect(file.summary.avgMonthlyInflow).toBe(metrics.avgMonthlyInflow);
    expect(file.loanRequest.monthlyEmi).toBe(buildLoanReport(metrics, loan).affordability.emi);
    expect(file.readiness.score).toBe(buildLoanReport(metrics, loan).score.score);
  });
});

describe("lender PDF", () => {
  it("produces a PDF even when names have characters the standard fonts lack", async () => {
    const bytes = await createLenderPdf(make(["cashflow-summary"], "ಲಕ್ಷ್ಮಿ ಅಂಗಡಿ ₹ Store"));
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(2000);
  });

  it("replaces characters it cannot draw", () => {
    expect(pdfSafe("Rs ₹5 ಅ é")).toBe("Rs Rs5 ? é");
  });
});

describe("getActiveConsent", () => {
  it("asks only for a grant of this business that is live", async () => {
    consentGrant.findFirst.mockResolvedValue(null);
    const at = new Date("2026-12-03T00:00:00Z");
    expect(await getActiveConsent({ businessId: "b1", consentId: "c9", now: at })).toBeNull();
    expect(consentGrant.findFirst).toHaveBeenCalledWith({
      where: { id: "c9", businessId: "b1", revokedAt: null, expiresAt: { gt: at } },
      select: { id: true, recipient: true, scopes: true, expiresAt: true },
    });
  });
});
