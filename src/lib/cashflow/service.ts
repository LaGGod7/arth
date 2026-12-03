import { createHash } from "node:crypto";

import { categorizeRows } from "@/lib/cashflow/categorize";
import { describeGuaranteeSupport } from "@/lib/cashflow/guarantee";
import { assessAffordability, computeProfile, type CashflowMetrics } from "@/lib/cashflow/profile";
import { scoreCashflow } from "@/lib/cashflow/score";
import type { CategorizedRow, CategoryRuleInput, StatementRow } from "@/lib/cashflow/types";
import { CATEGORIES, MAX_TRANSACTIONS_PER_BUSINESS } from "@/lib/cashflow/validation";

export type TransactionSourceName = "CSV_UPLOAD" | "STATEMENT_EXTRACT" | "SYNTHETIC" | "MANUAL";

export interface StoredTransactionInput extends CategorizedRow {
  fingerprint: string;
  source: TransactionSourceName;
}

/** Everything the service needs from storage. A fake in tests, Prisma in the app. */
export interface CashflowStore {
  countTransactions(businessId: string): Promise<number>;
  /** Inserts rows, silently skipping fingerprints already stored. Returns how many were new. */
  insertTransactions(businessId: string, rows: StoredTransactionInput[]): Promise<number>;
  listTransactions(businessId: string): Promise<CategorizedRow[]>;
  listRules(businessId: string): Promise<CategoryRuleInput[]>;
  saveRule(businessId: string, rule: CategoryRuleInput): Promise<void>;
  /** Applies a category to rows the owner has not confirmed yet whose narration contains the pattern. */
  recategorize(businessId: string, pattern: string, category: string): Promise<number>;
  saveProfile(businessId: string, metrics: CashflowMetrics): Promise<void>;
}

export class ServiceError extends Error {}

/** Same row twice in a file is two payments; the same row in two uploads is one. The counter handles both. */
export function fingerprintRows(rows: StatementRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const base = [row.date, row.amount.toFixed(2), row.direction, row.description, row.balance === null ? "" : row.balance.toFixed(2)].join("|");
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return createHash("sha256").update(`${base}|${count}`).digest("hex");
  });
}

export interface ImportResult {
  received: number;
  inserted: number;
  duplicates: number;
  metrics: CashflowMetrics | null;
}

export async function importStatement(args: {
  store: CashflowStore;
  businessId: string;
  rows: StatementRow[];
  source: TransactionSourceName;
}): Promise<ImportResult> {
  const { store, businessId, rows, source } = args;
  const existing = await store.countTransactions(businessId);
  if (existing + rows.length > MAX_TRANSACTIONS_PER_BUSINESS) {
    throw new ServiceError("This would go over the limit of stored transactions for one business.");
  }
  const rules = await store.listRules(businessId);
  const categorized = categorizeRows(rows, rules);
  const fingerprints = fingerprintRows(rows);
  const inserted = await store.insertTransactions(
    businessId,
    categorized.map((row, index) => ({ ...row, fingerprint: fingerprints[index], source })),
  );
  const metrics = await refreshProfile(store, businessId);
  return { received: rows.length, inserted, duplicates: rows.length - inserted, metrics };
}

export async function refreshProfile(store: CashflowStore, businessId: string): Promise<CashflowMetrics | null> {
  const metrics = computeProfile(await store.listTransactions(businessId));
  if (metrics) await store.saveProfile(businessId, metrics);
  return metrics;
}

/** "Anything with SHREE is stock." Saved for later statements and applied to rows not yet confirmed. */
export async function addCategoryRule(args: { store: CashflowStore; businessId: string; pattern: string; category: string }) {
  const pattern = args.pattern.trim().toLowerCase();
  if (pattern.length < 3) throw new ServiceError("Use at least 3 letters so the rule does not match everything.");
  if (!(CATEGORIES as readonly string[]).includes(args.category)) throw new ServiceError("Unknown category.");
  await args.store.saveRule(args.businessId, { pattern, category: args.category });
  const changed = await args.store.recategorize(args.businessId, pattern, args.category);
  const metrics = await refreshProfile(args.store, args.businessId);
  return { changed, metrics };
}

export interface LoanReport {
  affordability: ReturnType<typeof assessAffordability>;
  score: ReturnType<typeof scoreCashflow>;
  guarantee: ReturnType<typeof describeGuaranteeSupport>;
}

export function buildLoanReport(metrics: CashflowMetrics, loan: { amount: number; annualRatePercent: number; months: number }): LoanReport {
  const affordability = assessAffordability(metrics, loan);
  const score = scoreCashflow({
    monthsCovered: metrics.monthsCovered,
    avgMonthlyNet: metrics.avgMonthlyNet,
    medianMonthlyNet: metrics.medianMonthlyNet,
    affordableEmi: metrics.affordableEmi,
    inflowVariation: metrics.inflowVariation,
    activeDaysRatio: metrics.activeDaysRatio,
    topPayerShare: metrics.topPayerShare,
    lowBalanceShare: metrics.lowBalanceShare,
    emi: affordability.emi,
  });
  const guarantee = describeGuaranteeSupport({ requestedAmount: loan.amount, collateralFree: true });
  return { affordability, score, guarantee };
}
