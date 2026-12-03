/** A statement row after parsing. Dates are ISO `YYYY-MM-DD` strings; amounts are positive rupees. */
export interface StatementRow {
  date: string;
  description: string;
  amount: number;
  direction: "in" | "out";
  balance: number | null;
}

export interface CategorizedRow extends StatementRow {
  counterparty: string | null;
  category: string;
}

/** Categories that are not business income or spending and are excluded from the profile. */
export const EXCLUDED_INFLOW_CATEGORIES = new Set(["loan_disbursal", "own_transfer"]);
export const EXCLUDED_OUTFLOW_CATEGORIES = new Set(["own_transfer"]);

export interface CategoryRuleInput {
  pattern: string;
  category: string;
}
