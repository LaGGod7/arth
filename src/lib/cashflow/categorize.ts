import type { CategorizedRow, CategoryRuleInput, StatementRow } from "@/lib/cashflow/types";

/** Pulls a person or shop name out of common UPI narrations, or null when there is none. */
export function extractCounterparty(description: string): string | null {
  const parts = description.split("/").map((part) => part.trim());
  if (/^upi$/i.test(parts[0]) && parts.length >= 4) {
    const name = parts[3];
    if (name && !/^\d+$/.test(name)) return name.toUpperCase().slice(0, 60);
  }
  const dash = /^UPI-([^-]+)-/i.exec(description);
  if (dash && !/^\d+$/.test(dash[1])) return dash[1].trim().toUpperCase().slice(0, 60);
  return null;
}

const OUT_RULES: [RegExp, string][] = [
  [/\b(emi|nach|ecs)\b|loan\s*(repay|instal)|\bloan\b/i, "loan_emi"],
  [/\brent\b|landlord/i, "rent"],
  [/electric|bescom|mseb|hescom|power bill|water bill|\bjio\b|airtel|recharge|broadband|gas bill/i, "utilities"],
  [/salary|wages|\bpayroll\b/i, "wages"],
  [/\bgst\b|income tax|\btds\b|\btax\b/i, "tax"],
  [/\batm\b|cash wd|cash withdrawal|self withdrawal/i, "cash_withdrawal"],
  [/supplier|wholesale|traders|stores|agency|enterprises|distributors|textiles|fabrics|provision|dairy|mart\b/i, "stock"],
];

const IN_RULES: [RegExp, string][] = [
  [/loan\s*(disb|credit)|disbursal|disbursement/i, "loan_disbursal"],
  [/\bself\b|own acc|own account|transfer from self|sweep/i, "own_transfer"],
  [/cash dep|\bcdm\b|cash deposit/i, "cash_deposit"],
];

/**
 * Rules decide the category, not a model. Owner-confirmed rules (pattern text) win over built-in ones.
 */
export function categorizeRow(row: StatementRow, ownerRules: CategoryRuleInput[] = []): CategorizedRow {
  const text = row.description;
  const counterparty = extractCounterparty(text);
  const lower = text.toLowerCase();

  for (const rule of ownerRules) {
    if (rule.pattern && lower.includes(rule.pattern.toLowerCase())) {
      return { ...row, counterparty, category: rule.category };
    }
  }

  const rules = row.direction === "in" ? IN_RULES : OUT_RULES;
  for (const [pattern, category] of rules) {
    if (pattern.test(text)) return { ...row, counterparty, category };
  }
  if (row.direction === "in") return { ...row, counterparty, category: "sales" };
  return { ...row, counterparty, category: "other_expense" };
}

export function categorizeRows(rows: StatementRow[], ownerRules: CategoryRuleInput[] = []): CategorizedRow[] {
  return rows.map((row) => categorizeRow(row, ownerRules));
}
