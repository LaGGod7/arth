import type { CashflowMetrics } from "@/lib/cashflow/profile";

/**
 * Cash-flow readiness score.
 *
 * Rules, not a model, produce it. The inputs are limited to the shop's own money figures and the EMI being
 * asked about. Gender, caste, religion, name, age, PIN code and region are never inputs: the function
 * signature cannot receive them, and a test records every field it reads. The score never rejects anyone;
 * the lowest band means "a person should look at this", not a refusal.
 */

/** The only fields the score may read. A test fails if the score touches anything else. */
export const SCORE_INPUT_FIELDS = [
  "monthsCovered",
  "avgMonthlyNet",
  "medianMonthlyNet",
  "affordableEmi",
  "inflowVariation",
  "activeDaysRatio",
  "topPayerShare",
  "lowBalanceShare",
  "emi",
] as const;

export type ScoreInput = Pick<CashflowMetrics, Exclude<(typeof SCORE_INPUT_FIELDS)[number], "emi">> & { emi: number };

export type ScoreBand = "strong" | "moderate" | "needs-review" | "insufficient-data";

export interface ReasonCode {
  code: string;
  effect: "helps" | "hurts" | "neutral";
  points: number;
  maxPoints: number;
  text: string;
}

export interface ScoreResult {
  score: number | null;
  band: ScoreBand;
  /** What the band means for a person. Never a rejection. */
  guidance: string;
  reasons: ReasonCode[];
}

const MIN_MONTHS = 3;

/** 1 at or below `good`, 0 at or above `bad`, straight line between. Works whichever is larger. */
function ramp(value: number, good: number, bad: number): number {
  if (good === bad) return value === good ? 1 : 0;
  const t = (value - bad) / (good - bad);
  return Math.max(0, Math.min(1, t));
}

const inr = (value: number) => `Rs ${Math.round(value).toLocaleString("en-IN")}`;
const pct = (value: number) => `${Math.round(value * 100)}%`;

function reason(code: string, maxPoints: number, fraction: number, text: string): ReasonCode {
  const points = Math.round(maxPoints * fraction * 10) / 10;
  const effect = fraction >= 0.7 ? "helps" : fraction <= 0.4 ? "hurts" : "neutral";
  return { code, effect, points, maxPoints, text };
}

export function scoreCashflow(input: ScoreInput): ScoreResult {
  if (input.monthsCovered < MIN_MONTHS) {
    return {
      score: null,
      band: "insufficient-data",
      guidance: `We need at least ${MIN_MONTHS} months of statements to say anything fair. Add more months.`,
      reasons: [
        {
          code: "HISTORY_TOO_SHORT",
          effect: "hurts",
          points: 0,
          maxPoints: 100,
          text: `Only ${input.monthsCovered} month(s) of statements were provided.`,
        },
      ],
    };
  }

  const reasons: ReasonCode[] = [];

  // 1. Can the surplus carry this EMI? (35)
  const surplus = Math.min(input.avgMonthlyNet, input.medianMonthlyNet);
  let coverage = 0;
  if (surplus > 0 && input.emi > 0) coverage = ramp(input.emi / surplus, 0.3, 1);
  else if (surplus > 0 && input.emi === 0) coverage = 1;
  reasons.push(
    reason(
      "EMI_AFFORDABILITY",
      35,
      coverage,
      surplus > 0
        ? `The new EMI of ${inr(input.emi)} is ${pct(input.emi / surplus)} of the usual monthly surplus of ${inr(surplus)}.`
        : "The shop has not been keeping a monthly surplus over this period.",
    ),
  );

  // 2. Is income steady month to month? (20)
  const steadiness = ramp(input.inflowVariation, 0.15, 0.6);
  reasons.push(reason("INCOME_STEADINESS", 20, steadiness, `Monthly takings vary by about ${pct(input.inflowVariation)} around their average.`));

  // 3. Does money come in on most days? (15)
  const activity = ramp(input.activeDaysRatio, 0.9, 0.4);
  reasons.push(reason("DAILY_ACTIVITY", 15, activity, `Money came in on ${pct(input.activeDaysRatio)} of the days in the statement.`));

  // 4. Does one payer carry the business? (10)
  if (input.topPayerShare === null) {
    reasons.push({ code: "PAYER_SPREAD", effect: "neutral", points: 5, maxPoints: 10, text: "Payer names were not clear enough to judge how spread out the customers are." });
  } else {
    reasons.push(reason("PAYER_SPREAD", 10, ramp(input.topPayerShare, 0.25, 0.7), `The largest single payer is ${pct(input.topPayerShare)} of takings.`));
  }

  // 5. Is there a cash buffer? (10)
  if (input.lowBalanceShare === null) {
    reasons.push({ code: "CASH_BUFFER", effect: "neutral", points: 5, maxPoints: 10, text: "The statement had no balances, so the cash buffer could not be checked." });
  } else {
    reasons.push(reason("CASH_BUFFER", 10, ramp(input.lowBalanceShare, 0, 0.3), `The balance was under Rs 1,000 on ${pct(input.lowBalanceShare)} of readings.`));
  }

  // 6. How much history? (10)
  reasons.push(reason("HISTORY_LENGTH", 10, ramp(input.monthsCovered, 6, MIN_MONTHS), `${input.monthsCovered} months of statements were provided.`));

  let score = Math.round(reasons.reduce((sum, r) => sum + r.points, 0));

  // Affordability gates the result: a loan the shop cannot pay from its surplus cannot score well on other things.
  const ceiling = surplus <= 0 || input.emi > surplus ? 44 : input.emi > surplus * 0.8 ? 69 : 100;
  if (score > ceiling) {
    reasons.push({
      code: "AFFORDABILITY_LIMIT",
      effect: "hurts",
      points: ceiling - score,
      maxPoints: 0,
      text: "The EMI is too large for the shop's usual surplus, so the score is held down whatever else looks good.",
    });
    score = ceiling;
  }
  const band: ScoreBand = score >= 70 ? "strong" : score >= 45 ? "moderate" : "needs-review";
  const guidance =
    band === "strong"
      ? "The cash flow supports this loan. The lender makes the decision."
      : band === "moderate"
        ? "The cash flow partly supports this loan. A smaller amount or longer tenure may fit better. The lender makes the decision."
        : "A person should review this application with the owner before it goes further. This does not mean the loan is refused.";
  return { score, band, guidance, reasons };
}
