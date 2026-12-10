import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cashflowMessages } from "@/lib/i18n-cashflow";

// Every plain-text <T>...</T> on the cash-flow business page must have a Kannada and Hindi entry,
// so a screen never silently falls back to English for a sentence a borrower needs to read.
describe("cash-flow page translations", () => {
  it("covers every literal <T> string on the business page", () => {
    const src = readFileSync("src/app/(applicant)/business/[businessId]/page.tsx", "utf8");
    const literals = [...src.matchAll(/<T>([^<>{}]+)<\/T>/g)].map((m) => m[1].trim().replace(/&apos;/g, "'").replace(/&amp;/g, "&")).filter(Boolean);
    const missing = literals.filter((t) => !(t in cashflowMessages));
    expect(missing).toEqual([]);
  });
});
