import { maxPrincipalForEmi, monthlyEmi } from "@/lib/cashflow/emi";
import { EXCLUDED_INFLOW_CATEGORIES, EXCLUDED_OUTFLOW_CATEGORIES, type CategorizedRow } from "@/lib/cashflow/types";

export const PROFILE_VERSION = 1;

export interface MonthSummary {
  month: string;
  inflow: number;
  outflow: number;
  net: number;
}

export interface CashflowMetrics {
  version: number;
  windowStart: string;
  windowEnd: string;
  monthsCovered: number;
  transactionCount: number;
  monthly: MonthSummary[];
  avgMonthlyInflow: number;
  medianMonthlyInflow: number;
  worstMonthInflow: number;
  avgMonthlyOutflow: number;
  avgMonthlyNet: number;
  medianMonthlyNet: number;
  /** Spread of monthly inflow relative to its average. Lower is steadier. */
  inflowVariation: number;
  /** Share of days in the window with at least one sale. */
  activeDaysRatio: number;
  /** Largest single payer's share of inflow, or null when payers are unknown. */
  topPayerShare: number | null;
  /** How many different payers are known, or null when payers are mostly unknown. */
  distinctPayers: number | null;
  /** Best month's inflow divided by the weakest month's. Near 1 is steady; high means a strong season. Null if a month had no inflow. */
  seasonalSwing: number | null;
  existingEmiMonthly: number;
  lowestBalance: number | null;
  /** Share of balance readings under Rs 1,000, or null when the statement has no balances. */
  lowBalanceShare: number | null;
  /** Monthly amount a new EMI can use without strain: half of the cautious monthly surplus. */
  affordableEmi: number;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function monthIndex(month: string): number {
  const [year, m] = month.split("-").map(Number);
  return year * 12 + (m - 1);
}

function monthKey(index: number): string {
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

function daysBetweenInclusive(start: string, end: string): number {
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/** Every figure is computed here from the rows. No model is involved. */
export function computeProfile(rows: CategorizedRow[], options: { cushion?: number } = {}): CashflowMetrics | null {
  if (!rows.length) return null;
  const cushion = options.cushion ?? 0.5;
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const windowStart = sorted[0].date;
  const windowEnd = sorted[sorted.length - 1].date;

  const first = monthIndex(windowStart.slice(0, 7));
  const last = monthIndex(windowEnd.slice(0, 7));
  const monthsCovered = last - first + 1;
  const byMonth = new Map<string, MonthSummary>();
  for (let i = first; i <= last; i += 1) byMonth.set(monthKey(i), { month: monthKey(i), inflow: 0, outflow: 0, net: 0 });

  const saleDays = new Set<string>();
  const payers = new Map<string, number>();
  let businessInflow = 0;
  let emiTotal = 0;

  for (const row of sorted) {
    const summary = byMonth.get(row.date.slice(0, 7))!;
    if (row.direction === "in") {
      if (EXCLUDED_INFLOW_CATEGORIES.has(row.category)) continue;
      summary.inflow += row.amount;
      businessInflow += row.amount;
      saleDays.add(row.date);
      if (row.counterparty) payers.set(row.counterparty, (payers.get(row.counterparty) ?? 0) + row.amount);
    } else {
      if (EXCLUDED_OUTFLOW_CATEGORIES.has(row.category)) continue;
      summary.outflow += row.amount;
      if (row.category === "loan_emi") emiTotal += row.amount;
    }
  }

  const monthly = [...byMonth.values()].map((m) => ({
    month: m.month,
    inflow: round2(m.inflow),
    outflow: round2(m.outflow),
    net: round2(m.inflow - m.outflow),
  }));
  const inflows = monthly.map((m) => m.inflow);
  const nets = monthly.map((m) => m.net);
  const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;
  const avgInflow = mean(inflows);
  const stdev = Math.sqrt(mean(inflows.map((v) => (v - avgInflow) ** 2)));
  const avgNet = mean(nets);
  const medianNet = median(nets);

  const balances = sorted.map((r) => r.balance).filter((b): b is number => b !== null);
  const knownInflow = [...payers.values()].reduce((s, v) => s + v, 0);
  const topPayer = Math.max(0, ...payers.values());

  return {
    version: PROFILE_VERSION,
    windowStart,
    windowEnd,
    monthsCovered,
    transactionCount: sorted.length,
    monthly,
    avgMonthlyInflow: round2(avgInflow),
    medianMonthlyInflow: round2(median(inflows)),
    worstMonthInflow: round2(Math.min(...inflows)),
    avgMonthlyOutflow: round2(mean(monthly.map((m) => m.outflow))),
    avgMonthlyNet: round2(avgNet),
    medianMonthlyNet: round2(medianNet),
    inflowVariation: avgInflow > 0 ? round2(stdev / avgInflow) : 0,
    activeDaysRatio: round2(saleDays.size / daysBetweenInclusive(windowStart, windowEnd)),
    topPayerShare: knownInflow > 0 && knownInflow >= businessInflow * 0.5 ? round2(topPayer / knownInflow) : null,
    distinctPayers: knownInflow > 0 && knownInflow >= businessInflow * 0.5 ? payers.size : null,
    seasonalSwing: monthly.length >= 3 && Math.min(...inflows) > 0 ? round2(Math.max(...inflows) / Math.min(...inflows)) : null,
    existingEmiMonthly: round2(emiTotal / monthsCovered),
    lowestBalance: balances.length ? round2(Math.min(...balances)) : null,
    lowBalanceShare: balances.length ? round2(balances.filter((b) => b < 1000).length / balances.length) : null,
    affordableEmi: round2(Math.max(0, Math.min(avgNet, medianNet)) * cushion),
  };
}

export type AffordabilityVerdict = "comfortable" | "tight" | "stretched";

export interface Affordability {
  emi: number;
  affordableEmi: number;
  verdict: AffordabilityVerdict;
  maxLoanAtThisRate: number;
}

/** Can the shop carry this loan? `tight` means the EMI is over the comfortable limit but under 80% of surplus. */
export function assessAffordability(
  metrics: CashflowMetrics,
  loan: { amount: number; annualRatePercent: number; months: number },
): Affordability {
  const emi = round2(monthlyEmi(loan.amount, loan.annualRatePercent, loan.months));
  const surplus = Math.min(metrics.avgMonthlyNet, metrics.medianMonthlyNet);
  let verdict: AffordabilityVerdict;
  if (surplus <= 0) verdict = "stretched";
  else if (emi <= metrics.affordableEmi) verdict = "comfortable";
  else if (emi <= surplus * 0.8) verdict = "tight";
  else verdict = "stretched";
  return {
    emi,
    affordableEmi: metrics.affordableEmi,
    verdict,
    maxLoanAtThisRate: Math.floor(maxPrincipalForEmi(metrics.affordableEmi, loan.annualRatePercent, loan.months)),
  };
}
