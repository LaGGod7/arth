import { createHash } from "node:crypto";

import type { CashflowMetrics } from "@/lib/cashflow/profile";
import type { LoanReport } from "@/lib/cashflow/service";
import type { CategorizedRow } from "@/lib/cashflow/types";
import { scrubIdentifiers } from "@/lib/security/pseudonymize";

export const LENDER_FILE_VERSION = 1;

export interface LenderFile {
  schemaVersion: number;
  generatedAt: string;
  business: { name: string; tradeType: string; city: string | null; state: string | null };
  sharedWith: string;
  scopes: string[];
  consentValidUntil: string;
  period: { from: string; to: string; months: number; transactionCount: number };
  summary: {
    avgMonthlyInflow: number;
    medianMonthlyInflow: number;
    worstMonthInflow: number;
    avgMonthlyOutflow: number;
    avgMonthlyNet: number;
    existingEmiMonthly: number;
    inflowVariation: number;
    activeDaysRatio: number;
    topPayerShare: number | null;
    lowBalanceShare: number | null;
  };
  monthly: CashflowMetrics["monthly"];
  categoryTotals: { category: string; direction: "in" | "out"; total: number }[];
  loanRequest: { amount: number; annualRatePercent: number; months: number; monthlyEmi: number };
  affordability: { verdict: string; comfortableEmi: number; largestLoanAtThisRate: number };
  readiness: { score: number | null; band: string; guidance: string; reasons: { code: string; effect: string; points: number; maxPoints: number; text: string }[] };
  creditGuarantee: { applicable: boolean; summary: string; sourceUrl: string };
  /** Present only when the owner allowed the lender to see individual transactions. Account and phone numbers are removed. */
  transactions?: { date: string; direction: "in" | "out"; amount: number; category: string; description: string }[];
  method: string[];
  integrity: { algorithm: "sha256"; hash: string };
}

const METHOD_NOTES = [
  "Every figure was calculated by fixed rules from the statement rows the owner reviewed and saved. No AI model produced any number in this file.",
  "Loans received and transfers between the owner's own accounts are not counted as income.",
  "The readiness score uses only the business's money figures and the requested EMI. It does not use the owner's name, gender, caste, religion, age or location.",
  "The score is an aid for a person to read. It is not a credit decision, and the lender decides.",
  "Comfortable EMI is half of the cautious monthly surplus (the lower of the average and the median).",
];

/** Stable JSON with sorted keys, so the same content always produces the same hash. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function hashOf(file: Omit<LenderFile, "integrity">): string {
  return createHash("sha256").update(canonicalJson(file)).digest("hex");
}

export function totalsByCategory(rows: CategorizedRow[]): LenderFile["categoryTotals"] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const key = `${row.direction}|${row.category}`;
    totals.set(key, (totals.get(key) ?? 0) + row.amount);
  }
  return [...totals.entries()]
    .map(([key, total]) => {
      const [direction, category] = key.split("|");
      return { category, direction: direction as "in" | "out", total: Math.round(total * 100) / 100 };
    })
    .sort((a, b) => b.total - a.total);
}

export function buildLenderFile(args: {
  now: Date;
  business: { name: string; tradeType: string; city: string | null; state: string | null };
  consent: { recipient: string; scopes: string[]; expiresAt: Date };
  metrics: CashflowMetrics;
  rows: CategorizedRow[];
  loan: { amount: number; annualRatePercent: number; months: number };
  report: LoanReport;
}): LenderFile {
  const { metrics, report, consent } = args;
  const body: Omit<LenderFile, "integrity"> = {
    schemaVersion: LENDER_FILE_VERSION,
    generatedAt: args.now.toISOString(),
    business: { ...args.business },
    sharedWith: consent.recipient,
    scopes: [...consent.scopes].sort(),
    consentValidUntil: consent.expiresAt.toISOString(),
    period: { from: metrics.windowStart, to: metrics.windowEnd, months: metrics.monthsCovered, transactionCount: metrics.transactionCount },
    summary: {
      avgMonthlyInflow: metrics.avgMonthlyInflow,
      medianMonthlyInflow: metrics.medianMonthlyInflow,
      worstMonthInflow: metrics.worstMonthInflow,
      avgMonthlyOutflow: metrics.avgMonthlyOutflow,
      avgMonthlyNet: metrics.avgMonthlyNet,
      existingEmiMonthly: metrics.existingEmiMonthly,
      inflowVariation: metrics.inflowVariation,
      activeDaysRatio: metrics.activeDaysRatio,
      topPayerShare: metrics.topPayerShare,
      lowBalanceShare: metrics.lowBalanceShare,
    },
    monthly: metrics.monthly,
    categoryTotals: totalsByCategory(args.rows),
    loanRequest: { ...args.loan, monthlyEmi: report.affordability.emi },
    affordability: {
      verdict: report.affordability.verdict,
      comfortableEmi: report.affordability.affordableEmi,
      largestLoanAtThisRate: report.affordability.maxLoanAtThisRate,
    },
    readiness: {
      score: report.score.score,
      band: report.score.band,
      guidance: report.score.guidance,
      reasons: report.score.reasons.map(({ code, effect, points, maxPoints, text }) => ({ code, effect, points, maxPoints, text })),
    },
    creditGuarantee: { applicable: report.guarantee.applicable, summary: report.guarantee.summary, sourceUrl: report.guarantee.sourceUrl },
    method: METHOD_NOTES,
  };
  if (consent.scopes.includes("transactions")) {
    body.transactions = args.rows.map((row) => ({
      date: row.date,
      direction: row.direction,
      amount: row.amount,
      category: row.category,
      description: scrubIdentifiers(row.description),
    }));
  }
  return { ...body, integrity: { algorithm: "sha256", hash: hashOf(body) } };
}

/** True when the content still matches its recorded hash. Any edit to a figure breaks it. */
export function verifyLenderFile(file: LenderFile): boolean {
  const { integrity, ...body } = file;
  return integrity?.algorithm === "sha256" && integrity.hash === hashOf(body);
}
