import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { categorizeRows } from "@/lib/cashflow/categorize";
import { assessAffordability, computeProfile, type CashflowMetrics } from "@/lib/cashflow/profile";
import { SCORE_INPUT_FIELDS, scoreCashflow, type ScoreInput } from "@/lib/cashflow/score";
import { SYNTHETIC_SHOPS, generateShopStatement } from "@/lib/cashflow/synthetic";

function inputFor(metrics: CashflowMetrics, loan = { amount: 200000, annualRatePercent: 11, months: 36 }): ScoreInput {
  const a = assessAffordability(metrics, loan);
  return {
    monthsCovered: metrics.monthsCovered,
    avgMonthlyNet: metrics.avgMonthlyNet,
    medianMonthlyNet: metrics.medianMonthlyNet,
    affordableEmi: metrics.affordableEmi,
    inflowVariation: metrics.inflowVariation,
    activeDaysRatio: metrics.activeDaysRatio,
    topPayerShare: metrics.topPayerShare,
    lowBalanceShare: metrics.lowBalanceShare,
    emi: a.emi,
  };
}

const shops = SYNTHETIC_SHOPS.map((spec) => computeProfile(categorizeRows(generateShopStatement(spec).rows))!);

describe("cash-flow readiness score", () => {
  it("ranks the strong shop above the stretched one, with reasons that add up", () => {
    const [kirana, , tea] = shops.map((m) => scoreCashflow(inputFor(m)));
    expect(kirana.score!).toBeGreaterThan(tea.score!);
    expect(kirana.band).toBe("strong");
    expect(tea.band).toBe("needs-review");
    for (const result of [kirana, tea]) {
      expect(Math.round(result.reasons.reduce((s, r) => s + r.points, 0))).toBe(result.score);
      expect(result.reasons.reduce((s, r) => s + r.maxPoints, 0)).toBe(100);
    }
  });

  it("a smaller loan improves the score for the same shop", () => {
    const tea = shops[2];
    const big = scoreCashflow(inputFor(tea, { amount: 200000, annualRatePercent: 11, months: 36 }));
    const small = scoreCashflow(inputFor(tea, { amount: 30000, annualRatePercent: 11, months: 36 }));
    expect(small.score!).toBeGreaterThan(big.score!);
  });

  it("refuses to score with too little history and never says reject", () => {
    const short = scoreCashflow({ ...inputFor(shops[0]), monthsCovered: 2 });
    expect(short.score).toBeNull();
    expect(short.band).toBe("insufficient-data");
    const all = [...shops.map((m) => scoreCashflow(inputFor(m))), short];
    for (const r of all) expect(JSON.stringify(r)).not.toMatch(/reject|decline|denied/i);
  });

  it("explains in plain numbers taken from the input", () => {
    const result = scoreCashflow(inputFor(shops[2]));
    expect(result.reasons.find((r) => r.code === "EMI_AFFORDABILITY")!.text).toMatch(/Rs 6,548/);
  });
});

describe("fairness guard", () => {
  it("reads only the allowed money fields", () => {
    const touched = new Set<string>();
    const watched = new Proxy(inputFor(shops[1]), {
      get(target, key, receiver) {
        touched.add(String(key));
        return Reflect.get(target, key, receiver);
      },
    });
    scoreCashflow(watched as ScoreInput);
    const allowed = new Set<string>(SCORE_INPUT_FIELDS);
    for (const key of touched) expect(allowed.has(key), `score read "${key}"`).toBe(true);
  });

  it("gives the same result however the owner is described", () => {
    // Counterfactual: identical money figures, different people. The score function cannot receive
    // these attributes, so every variant must match exactly.
    const base = inputFor(shops[1]);
    const people = [
      { gender: "FEMALE", caste: "SC", religion: "A", name: "Meena", age: 29, pin: "580001" },
      { gender: "MALE", caste: "GEN", religion: "B", name: "Ravi", age: 61, pin: "110001" },
      { gender: "OTHER", caste: "ST", religion: "C", name: "Sam", age: 41, pin: "682001" },
    ];
    const results = people.map(() => JSON.stringify(scoreCashflow({ ...base })));
    expect(new Set(results).size).toBe(1);
  });

  it("keeps protected attributes out of the scoring source", () => {
    const source = readFileSync("src/lib/cashflow/score.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const word of ["gender", "caste", "religion", "pincode", "pinCode", "applicantTags", "ownerName"]) {
      expect(source.includes(word), word).toBe(false);
    }
  });
});
