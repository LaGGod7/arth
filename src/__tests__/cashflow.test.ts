import { describe, expect, it } from "vitest";

import { categorizeRow, categorizeRows, extractCounterparty } from "@/lib/cashflow/categorize";
import { maxPrincipalForEmi, monthlyEmi } from "@/lib/cashflow/emi";
import { parseAmount, parseDate, parseStatementCsv } from "@/lib/cashflow/parse-csv";
import { assessAffordability, computeProfile } from "@/lib/cashflow/profile";
import { SYNTHETIC_SHOPS, generateShopStatement, statementToCsv } from "@/lib/cashflow/synthetic";

describe("parseDate and parseAmount", () => {
  it("reads common Indian date formats and rejects impossible dates", () => {
    expect(parseDate("05/06/2026")).toBe("2026-06-05");
    expect(parseDate("5-6-26")).toBe("2026-06-05");
    expect(parseDate("2026-06-05")).toBe("2026-06-05");
    expect(parseDate("05 Jun 2026")).toBe("2026-06-05");
    expect(parseDate("05-Jun-26")).toBe("2026-06-05");
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("hello")).toBeNull();
  });

  it("reads amounts with commas, symbols, brackets and Dr/Cr", () => {
    expect(parseAmount("1,23,456.50")).toBe(123456.5);
    expect(parseAmount("₹ 500")).toBe(500);
    expect(parseAmount("(250)")).toBe(-250);
    expect(parseAmount("700 Dr")).toBe(-700);
    expect(parseAmount("700 Cr")).toBe(700);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNaN();
  });
});

describe("parseStatementCsv", () => {
  it("parses debit and credit columns, quoted commas, and finds balances", () => {
    const csv = [
      "Account statement",
      "Date,Narration,Debit,Credit,Balance",
      '01/06/2026,"UPI/CR/1/RAVI PATIL/ybl/Pay, thanks",,"1,000.00","11,000.00"',
      "02/06/2026,NEFT DR RENT,4000.00,,7000.00",
      "Closing balance,,,,7000.00",
    ].join("\n");
    const result = parseStatementCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({ date: "2026-06-01", amount: 1000, direction: "in", balance: 11000 });
    expect(result.rows[0].description).toContain("Pay, thanks");
    expect(result.openingBalance).toBe(10000);
    expect(result.closingBalance).toBe(7000);
  });

  it("handles a single signed amount column and newest-first order", () => {
    const csv = ["Txn Date;Description;Amount", "03/06/2026;rent;-500", "01/06/2026;sale;900"].join("\n");
    const result = parseStatementCsv(csv);
    expect(result.rows.map((r) => r.date)).toEqual(["2026-06-01", "2026-06-03"]);
    expect(result.rows[1]).toMatchObject({ direction: "out", amount: 500 });
  });

  it("reports bad rows instead of guessing", () => {
    const csv = ["Date,Narration,Debit,Credit", "01/06/2026,ok,,100", "32/13/2026,bad date 12345,,50", "02/06/2026,both,10,20", "03/06/2026,none,,"].join("\n");
    const result = parseStatementCsv(csv);
    expect(result.rows).toHaveLength(1);
    expect(result.errors.map((e) => e.line).sort()).toEqual([3, 4, 5]);
  });

  it("explains when there is no usable header", () => {
    expect(parseStatementCsv("a,b,c\n1,2,3").errors[0].reason).toMatch(/header/);
  });
});

describe("categorize", () => {
  it("extracts counterparties from UPI narrations", () => {
    expect(extractCounterparty("UPI/CR/412345678901/ravi patil/ybl/Payment")).toBe("RAVI PATIL");
    expect(extractCounterparty("CASH DEPOSIT CDM")).toBeNull();
  });

  it("applies rules, and owner rules win", () => {
    const base = { date: "2026-06-01", amount: 100, balance: null };
    expect(categorizeRow({ ...base, description: "NACH DR LOAN EMI", direction: "out" }).category).toBe("loan_emi");
    expect(categorizeRow({ ...base, description: "NEFT RENT", direction: "out" }).category).toBe("rent");
    expect(categorizeRow({ ...base, description: "Loan disbursal", direction: "in" }).category).toBe("loan_disbursal");
    expect(categorizeRow({ ...base, description: "UPI/CR/1/AB/ybl/x", direction: "in" }).category).toBe("sales");
    const owned = categorizeRow({ ...base, description: "UPI/DR/1/SHREE/ybl/x", direction: "out" }, [{ pattern: "shree", category: "stock" }]);
    expect(owned.category).toBe("stock");
  });
});

describe("emi", () => {
  it("matches the standard formula and inverts it", () => {
    expect(monthlyEmi(100000, 12, 12)).toBeCloseTo(8884.88, 2);
    expect(monthlyEmi(12000, 0, 12)).toBe(1000);
    const emi = monthlyEmi(250000, 11, 36);
    expect(maxPrincipalForEmi(emi, 11, 36)).toBeCloseTo(250000, 0);
    expect(() => monthlyEmi(0, 10, 12)).toThrow();
  });
});

describe("profile on synthetic shops", () => {
  const profiles = SYNTHETIC_SHOPS.map((spec) => {
    const statement = generateShopStatement(spec);
    return { spec, statement, metrics: computeProfile(categorizeRows(statement.rows))! };
  });

  it("is deterministic", () => {
    const again = generateShopStatement(SYNTHETIC_SHOPS[0]);
    expect(again.rows).toEqual(profiles[0].statement.rows);
  });

  it("produces statements whose balances reconcile and never go negative", () => {
    for (const { statement } of profiles) {
      const net = statement.rows.reduce((s, r) => s + (r.direction === "in" ? r.amount : -r.amount), 0);
      expect(statement.openingBalance + net).toBeCloseTo(statement.closingBalance, 1);
      expect(Math.min(...statement.rows.map((r) => r.balance ?? 0))).toBeGreaterThanOrEqual(0);
    }
  });

  it("round-trips through the CSV parser unchanged", () => {
    const { statement } = profiles[1];
    const parsed = parseStatementCsv(statementToCsv(statement.rows));
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toEqual(statement.rows);
    expect(parsed.openingBalance).toBe(statement.openingBalance);
    expect(parsed.closingBalance).toBe(statement.closingBalance);
  });

  it("covers six months and separates a strong shop from a stressed one", () => {
    const [kirana, tailor, tea] = profiles.map((p) => p.metrics);
    for (const m of [kirana, tailor, tea]) expect(m.monthsCovered).toBe(6);
    expect(kirana.avgMonthlyInflow).toBeGreaterThan(tea.avgMonthlyInflow);
    expect(kirana.affordableEmi).toBeGreaterThan(tea.affordableEmi);
    expect(tea.existingEmiMonthly).toBeGreaterThan(0);
    expect(kirana.existingEmiMonthly).toBe(0);
    expect(tailor.inflowVariation).toBeGreaterThan(kirana.inflowVariation);
    expect(tailor.topPayerShare ?? 0).toBeGreaterThan(kirana.topPayerShare ?? 1);
  });

  it("reports how many payers are known and how seasonal the months are", () => {
    for (const { metrics: m } of profiles) {
      if (m.distinctPayers !== null) expect(m.distinctPayers).toBeGreaterThan(0);
      if (m.seasonalSwing !== null) expect(m.seasonalSwing).toBeGreaterThanOrEqual(1);
    }
    const [, tailor, tea] = profiles.map((p) => p.metrics);
    expect(tailor.seasonalSwing).not.toBeNull();
    expect(tea.seasonalSwing).not.toBeNull();
  });

  it("gives a verdict that follows the numbers", () => {
    const [kirana, , tea] = profiles.map((p) => p.metrics);
    const loan = { amount: 200000, annualRatePercent: 11, months: 36 };
    const strong = assessAffordability(kirana, loan);
    const weak = assessAffordability(tea, loan);
    expect(strong.emi).toBeCloseTo(monthlyEmi(200000, 11, 36), 0);
    expect(weak.verdict).not.toBe("comfortable");
    expect(assessAffordability(kirana, { ...loan, amount: 20000 }).verdict).toBe("comfortable");
    expect(strong.maxLoanAtThisRate).toBeGreaterThan(weak.maxLoanAtThisRate);
  });

  it("ignores loan disbursals and own transfers when measuring income", () => {
    const rows = categorizeRows([
      { date: "2026-06-01", description: "UPI/CR/1/RAVI/ybl/x", amount: 1000, direction: "in", balance: null },
      { date: "2026-06-02", description: "LOAN DISBURSAL", amount: 500000, direction: "in", balance: null },
      { date: "2026-06-03", description: "TRANSFER FROM SELF", amount: 9000, direction: "in", balance: null },
    ]);
    expect(computeProfile(rows)!.avgMonthlyInflow).toBe(1000);
  });

  it("returns null with no rows", () => {
    expect(computeProfile([])).toBeNull();
  });
});

import { describeGuaranteeSupport } from "@/lib/cashflow/guarantee";
import { evaluateEligibility, type Scheme } from "@/lib/matching";
import { loanSchemes } from "../../prisma/loan-schemes";

describe("CGTMSE guarantee", () => {
  it("is a lender guarantee for collateral-free loans up to Rs 10 crore", () => {
    expect(describeGuaranteeSupport({ requestedAmount: 500000, collateralFree: true }).applicable).toBe(true);
    expect(describeGuaranteeSupport({ requestedAmount: 500000, collateralFree: false }).applicable).toBe(false);
    expect(describeGuaranteeSupport({ requestedAmount: 100_000_001, collateralFree: true }).applicable).toBe(false);
    expect(describeGuaranteeSupport({ requestedAmount: 0, collateralFree: true }).applicable).toBe(false);
  });

  it("is not in the loan catalogue, because it is not a loan", () => {
    expect(loanSchemes.some((s) => /cgtmse/i.test(String(s.slug)))).toBe(false);
  });
});

describe("Stand-Up India rules", () => {
  const seed = loanSchemes.find((s) => s.slug === "stand-up-india")!;
  const scheme = { ...seed, id: "sui", minAmount: Number(seed.minAmount), maxAmount: Number(seed.maxAmount), projectCategories: seed.projectCategories as string[], eligibleTrades: [], eligibleGenders: [], eligibleApplicantTags: [], isActive: true } as unknown as Scheme;
  const base = { annualIncome: 300000, projectCategory: "trading", requestedAmount: 2_000_000, age: 34 };

  it("needs a woman, SC or ST owner AND a new venture", () => {
    expect(evaluateEligibility({ ...base, gender: "FEMALE", isNewVenture: true }, scheme).status).toBe("ELIGIBLE");
    expect(evaluateEligibility({ ...base, applicantTags: ["SC"], isNewVenture: true }, scheme).status).toBe("ELIGIBLE");
    expect(evaluateEligibility({ ...base, gender: "FEMALE", isNewVenture: false }, scheme).status).toBe("INELIGIBLE");
    expect(evaluateEligibility({ ...base, gender: "MALE", applicantTags: [], isNewVenture: true }, scheme).status).toBe("INELIGIBLE");
  });

  it("asks instead of assuming when facts are missing", () => {
    expect(evaluateEligibility({ ...base }, scheme).status).toBe("INFORMATION_MISSING");
    expect(evaluateEligibility({ ...base, gender: "FEMALE" }, scheme).status).toBe("INFORMATION_MISSING");
  });

  it("has an official source and the right loan range", () => {
    expect(seed.sourceUrl).toBe("https://www.standupmitra.in/");
    expect(Number(seed.minAmount)).toBe(1_000_000);
    expect(Number(seed.maxAmount)).toBe(10_000_000);
  });
});
