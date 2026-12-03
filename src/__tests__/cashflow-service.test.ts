import { describe, expect, it } from "vitest";

import { categorizeRow } from "@/lib/cashflow/categorize";
import type { CashflowMetrics } from "@/lib/cashflow/profile";
import { ServiceError, addCategoryRule, buildLoanReport, fingerprintRows, importStatement, type CashflowStore, type StoredTransactionInput } from "@/lib/cashflow/service";
import { SYNTHETIC_SHOPS, generateShopStatement } from "@/lib/cashflow/synthetic";
import type { CategorizedRow, CategoryRuleInput } from "@/lib/cashflow/types";
import { businessSchema, consentSchema, loanQuerySchema, ruleSchema, statementRowsSchema } from "@/lib/cashflow/validation";

function fakeStore() {
  const tx = new Map<string, (CategorizedRow & { fp: string; confirmed: boolean })[]>();
  const rules = new Map<string, CategoryRuleInput[]>();
  const profiles: CashflowMetrics[] = [];
  const store: CashflowStore = {
    async countTransactions(id) { return tx.get(id)?.length ?? 0; },
    async insertTransactions(id, rows: StoredTransactionInput[]) {
      const list = tx.get(id) ?? [];
      let added = 0;
      for (const row of rows) {
        if (list.some((r) => r.fp === row.fingerprint)) continue;
        list.push({ ...row, fp: row.fingerprint, confirmed: false });
        added += 1;
      }
      tx.set(id, list);
      return added;
    },
    async listTransactions(id) { return (tx.get(id) ?? []).map(({ fp: _fp, confirmed: _c, ...row }) => row); },
    async listRules(id) { return rules.get(id) ?? []; },
    async saveRule(id, rule) { rules.set(id, [...(rules.get(id) ?? []).filter((r) => r.pattern !== rule.pattern), rule]); },
    async recategorize(id, pattern, category) {
      let n = 0;
      for (const row of tx.get(id) ?? []) {
        if (!row.confirmed && row.description.toLowerCase().includes(pattern)) { row.category = category; row.confirmed = true; n += 1; }
      }
      return n;
    },
    async saveProfile(_id, metrics) { profiles.push(metrics); },
  };
  return { store, profiles, tx };
}

const kirana = generateShopStatement(SYNTHETIC_SHOPS[0]).rows;

describe("fingerprints", () => {
  it("treats the same payment twice in one file as two, and the same file twice as one", () => {
    const row = { date: "2026-06-01", description: "x", amount: 10, direction: "in" as const, balance: 5 };
    const [a, b] = fingerprintRows([row, row]);
    expect(a).not.toBe(b);
    expect(fingerprintRows([row, row])).toEqual([a, b]);
  });
});

describe("importStatement", () => {
  it("stores rows, builds a profile, and ignores a repeated upload", async () => {
    const { store, profiles } = fakeStore();
    const first = await importStatement({ store, businessId: "b1", rows: kirana, source: "CSV_UPLOAD" });
    expect(first).toMatchObject({ received: kirana.length, inserted: kirana.length, duplicates: 0 });
    expect(first.metrics?.monthsCovered).toBe(6);
    const again = await importStatement({ store, businessId: "b1", rows: kirana, source: "CSV_UPLOAD" });
    expect(again).toMatchObject({ inserted: 0, duplicates: kirana.length });
    expect(again.metrics?.avgMonthlyInflow).toBe(first.metrics?.avgMonthlyInflow);
    expect(profiles).toHaveLength(2);
  });

  it("keeps businesses apart", async () => {
    const { store } = fakeStore();
    await importStatement({ store, businessId: "b1", rows: kirana.slice(0, 50), source: "SYNTHETIC" });
    expect(await store.countTransactions("b2")).toBe(0);
  });

  it("refuses to grow past the storage limit", async () => {
    const { store } = fakeStore();
    store.countTransactions = async () => 19_999;
    await expect(importStatement({ store, businessId: "b", rows: kirana.slice(0, 5), source: "CSV_UPLOAD" })).rejects.toBeInstanceOf(ServiceError);
  });
});

describe("owner corrections", () => {
  it("a rule re-sorts matching rows and changes the profile", async () => {
    const { store } = fakeStore();
    const rows = [
      { date: "2026-06-01", description: "UPI/CR/1/AB/ybl/x", amount: 5000, direction: "in" as const, balance: null },
      { date: "2026-06-02", description: "UPI/DR/2/SHREE/ybl/x", amount: 1000, direction: "out" as const, balance: null },
      { date: "2026-07-02", description: "UPI/CR/3/CD/ybl/x", amount: 5000, direction: "in" as const, balance: null },
      { date: "2026-08-02", description: "UPI/CR/4/EF/ybl/x", amount: 5000, direction: "in" as const, balance: null },
    ];
    expect(categorizeRow(rows[1]).category).toBe("other_expense");
    const before = await importStatement({ store, businessId: "b", rows, source: "CSV_UPLOAD" });
    const result = await addCategoryRule({ store, businessId: "b", pattern: "  SHREE ", category: "own_transfer" });
    expect(result.changed).toBe(1);
    expect(result.metrics!.avgMonthlyOutflow).toBeLessThan(before.metrics!.avgMonthlyOutflow);
    // The rule also applies to later uploads.
    expect(await store.listRules("b")).toEqual([{ pattern: "shree", category: "own_transfer" }]);
  });

  it("refuses rules that would match everything or use an unknown category", async () => {
    const { store } = fakeStore();
    await expect(addCategoryRule({ store, businessId: "b", pattern: "up", category: "stock" })).rejects.toBeInstanceOf(ServiceError);
    await expect(addCategoryRule({ store, businessId: "b", pattern: "shree", category: "made-up" })).rejects.toBeInstanceOf(ServiceError);
  });
});

describe("loan report", () => {
  it("combines affordability, score and guarantee from the same figures", async () => {
    const { store } = fakeStore();
    const { metrics } = await importStatement({ store, businessId: "b", rows: kirana, source: "SYNTHETIC" });
    const report = buildLoanReport(metrics!, { amount: 200000, annualRatePercent: 11, months: 36 });
    expect(report.affordability.verdict).toBe("comfortable");
    expect(report.score.band).toBe("strong");
    expect(report.guarantee.applicable).toBe(true);
  });
});

describe("input validation", () => {
  it("rejects bad rows, future dates and oversized batches", () => {
    const ok = { date: "2026-06-01", description: "x", amount: 10, direction: "in", balance: null };
    expect(statementRowsSchema.safeParse([ok]).success).toBe(true);
    expect(statementRowsSchema.safeParse([{ ...ok, amount: -5 }]).success).toBe(false);
    expect(statementRowsSchema.safeParse([{ ...ok, date: "2031-01-01" }]).success).toBe(false);
    expect(statementRowsSchema.safeParse([{ ...ok, date: "2026-02-31" }]).success).toBe(false);
    expect(statementRowsSchema.safeParse([{ ...ok, direction: "sideways" }]).success).toBe(false);
    expect(statementRowsSchema.safeParse(Array(5001).fill(ok)).success).toBe(false);
    expect(statementRowsSchema.safeParse([]).success).toBe(false);
  });

  it("validates business, rule, consent and loan inputs", () => {
    expect(businessSchema.safeParse({ name: "Lakshmi Stores", tradeType: "Grocery", city: "", state: "" }).success).toBe(true);
    expect(businessSchema.safeParse({ name: "<script>", tradeType: "x" }).success).toBe(false);
    expect(ruleSchema.safeParse({ pattern: "ab", category: "stock" }).success).toBe(false);
    expect(consentSchema.safeParse({ recipient: "State Bank branch", scopes: ["cashflow-summary"], days: "30" }).success).toBe(true);
    expect(consentSchema.safeParse({ recipient: "Bank", scopes: ["everything"], days: "30" }).success).toBe(false);
    expect(consentSchema.safeParse({ recipient: "Bank", scopes: ["transactions"], days: "365" }).success).toBe(false);
    expect(loanQuerySchema.safeParse({ amount: "200000", rate: "11", months: "36" }).success).toBe(true);
    expect(loanQuerySchema.safeParse({ amount: "5", rate: "11", months: "36" }).success).toBe(false);
    expect(loanQuerySchema.safeParse({ amount: "200000", rate: "99", months: "36" }).success).toBe(false);
  });
});
