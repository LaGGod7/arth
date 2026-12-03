import { z } from "zod";

import { unmatchedNumber } from "@/lib/ai/verify-numbers";

export const PROMPT_VERSION = "2026-12-02.1";

const JSON_ONLY = "Reply with one JSON object only, no prose, no markdown.";

// ---- Applicant intent -------------------------------------------------------
export const intentSystem = [
  "You read a small-business owner's spoken or typed request and extract facts.",
  "Never guess. Use 0 for an unknown amount and an empty string for an unknown trade.",
  "Never infer gender, caste, religion or age; always return an empty string for gender.",
  'Fields: project_category ("Manufacturing" | "Service" | "Trading"), requested_amount (INR number),',
  "annual_income (INR number), trade (string), gender (always \"\"), confidence (0 to 1).",
  JSON_ONLY,
].join(" ");

export const intentSchema = z.object({
  project_category: z.enum(["Manufacturing", "Service", "Trading"]),
  requested_amount: z.number().nonnegative(),
  annual_income: z.number().nonnegative(),
  trade: z.string(),
  gender: z.string().default(""),
  confidence: z.number().min(0).max(1),
});

// ---- Statement rows ---------------------------------------------------------
export const statementSystem = [
  "You extract transactions from a bank or UPI statement. Copy exactly what is printed; never invent rows.",
  'Return {"opening_balance": number|null, "closing_balance": number|null, "rows": [{"date": "YYYY-MM-DD",',
  '"description": string, "amount": positive number in INR, "direction": "in"|"out", "balance": number|null}]}.',
  'Use "in" for money received (credit) and "out" for money paid (debit). If a value is not printed use null.',
  JSON_ONLY,
].join(" ");

export const statementSchema = z.object({
  opening_balance: z.number().nullable().default(null),
  closing_balance: z.number().nullable().default(null),
  rows: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        description: z.string().max(300),
        amount: z.number().positive(),
        direction: z.enum(["in", "out"]),
        balance: z.number().nullable().default(null),
      }),
    )
    .max(5000),
});
export type StatementExtraction = z.infer<typeof statementSchema>;

/** Rows must reproduce the printed balances, otherwise another provider is tried. */
export function checkStatement(value: StatementExtraction): string | null {
  for (const row of value.rows) {
    if (Number.isNaN(Date.parse(row.date))) return `bad date ${row.date}`;
  }
  if (value.opening_balance != null && value.closing_balance != null) {
    const net = value.rows.reduce((sum, row) => sum + (row.direction === "in" ? row.amount : -row.amount), 0);
    if (Math.abs(value.opening_balance + net - value.closing_balance) > 1) {
      return "rows do not reconcile with the opening and closing balance";
    }
  }
  return null;
}

// ---- Explanation of computed facts -----------------------------------------
export const explainSystem = (language: string) =>
  [
    `Write 2 to 4 short plain sentences in language code "${language}" for a small-business owner.`,
    "Use ONLY the numbers listed in the facts, written exactly as given. Do not add, round, convert or estimate any figure.",
    "Do not promise approval and do not give legal or financial advice.",
    'Return {"text": string}.',
    JSON_ONLY,
  ].join(" ");

export const explainSchema = z.object({ text: z.string().min(1).max(1200) });

export function checkExplanation(allowed: number[]) {
  return (value: z.infer<typeof explainSchema>) => unmatchedNumber(value.text, allowed);
}
