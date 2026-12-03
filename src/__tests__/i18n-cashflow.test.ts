import { describe, expect, it } from "vitest";

import { buildLoanReport } from "@/lib/cashflow/service";
import { renderMessage } from "@/lib/agent/templates";
import { cashflowMessages } from "@/lib/i18n-cashflow";
import { translate } from "@/lib/i18n";
import { SYNTHETIC_SHOPS, generateShopStatement } from "@/lib/cashflow/synthetic";
import { categorizeRows } from "@/lib/cashflow/categorize";
import { computeProfile } from "@/lib/cashflow/profile";
import { CATEGORY_LABELS } from "@/lib/cashflow/validation";

const hasLetters = /[\p{L}]/u;

describe("cash-flow translations", () => {
  it("every message has a Kannada and a Hindi version that differs from the English", () => {
    for (const [en, pair] of Object.entries(cashflowMessages)) {
      expect(pair, en).toHaveLength(2);
      for (const v of pair) { expect(v.trim(), en).not.toBe(""); expect(v, en).not.toBe(en); }
    }
  });
  it("keeps the figures when translating sentences that contain them", () => {
    const kn = translate("kn", "The new EMI of Rs 6,548 is 11% of the usual monthly surplus of Rs 59,000.");
    expect(kn).toContain("Rs 6,548");
    expect(kn).toContain("11%");
    expect(kn).toContain("Rs 59,000");
    expect(translate("hi", "Saved 120 new transactions; 4 were already saved and were skipped.")).toContain("120");
    expect(translate("hi", "30 days")).toBe("30 दिन");
  });
  it("leaves English untouched and unknown text (names, user content) alone", () => {
    expect(translate("en", "Cash flow")).toBe("Cash flow");
    expect(translate("kn", "Lakshmi Kirana Store")).toBe("Lakshmi Kirana Store");
  });
  it("covers every category label, scheme guarantee note and score sentence the screens can show", () => {
    const missing: string[] = [];
    const need = (text: string) => { if (translate("kn", text) === text || translate("hi", text) === text) missing.push(text); };
    Object.values(CATEGORY_LABELS).forEach(need);
    for (const spec of SYNTHETIC_SHOPS) {
      const rows = categorizeRows(generateShopStatement(spec).rows, []);
      const metrics = computeProfile(rows);
      if (!metrics) continue;
      const short = computeProfile(categorizeRows(generateShopStatement(spec).rows.slice(0, 120), []));
      if (short) { const r = buildLoanReport(short, { amount: 200000, annualRatePercent: 11, months: 36 }); need(r.score.guidance); r.score.reasons.forEach((x) => need(x.text)); }
      for (const [amount, months] of [[200000, 36], [900000, 12], [50000000, 24], [5000, 6]] as const) {
        const report = buildLoanReport(metrics, { amount, annualRatePercent: 11, months });
        need(report.score.guidance);
        report.score.reasons.forEach((r) => need(r.text));
        need(report.guarantee.summary);
      }
    }
    expect(missing).toEqual([]);
  });
  it("covers every reminder reason the agent can write", () => {
    for (const text of [
      "The newest transaction is 40 days old (2026-10-25).",
      "Only 3 of 6 months of statements are loaded.",
      "Permission for Sample Bank ends on 2026-12-08.",
    ]) { expect(translate("kn", text)).not.toBe(text); expect(translate("hi", text)).not.toBe(text); }
  });
  it("reminder message templates stay Latin-digit safe and non-empty in every language", () => {
    for (const lang of ["en", "hi", "kn"] as const) expect(hasLetters.test(renderMessage("STATEMENT_STALE", lang, { shop: "A", date: "2026-10-01" }))).toBe(true);
  });
});
