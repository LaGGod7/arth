import { z } from "zod";

/** Every category the profile understands. Owner corrections must use one of these. */
export const CATEGORIES = [
  "sales",
  "cash_deposit",
  "own_transfer",
  "loan_disbursal",
  "stock",
  "rent",
  "wages",
  "utilities",
  "tax",
  "loan_emi",
  "cash_withdrawal",
  "other_expense",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  sales: "Sales",
  cash_deposit: "Cash deposited",
  own_transfer: "Own transfer (not income)",
  loan_disbursal: "Loan received (not income)",
  stock: "Stock and materials",
  rent: "Rent",
  wages: "Wages",
  utilities: "Electricity, phone, internet",
  tax: "Tax",
  loan_emi: "Loan EMI",
  cash_withdrawal: "Cash withdrawn",
  other_expense: "Other spending",
};

export const CONSENT_SCOPES = ["cashflow-summary", "transactions"] as const;
export const CONSENT_DAYS = [7, 30, 90] as const;
export const MAX_BUSINESSES_PER_USER = 5;
export const MAX_TRANSACTIONS_PER_BUSINESS = 20_000;

const plainText = (min: number, max: number) => z.string().trim().min(min).max(max).regex(/^[^\u0000-\u001f\u007f<>]*$/, "Remove special characters");

export const businessSchema = z.object({
  name: plainText(2, 80),
  tradeType: plainText(2, 60),
  city: z.preprocess((v) => (v === "" || v == null ? undefined : v), plainText(2, 60).optional()),
  state: z.preprocess((v) => (v === "" || v == null ? undefined : v), plainText(2, 60).optional()),
});

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value && time >= Date.parse("2000-01-01T00:00:00Z") && time <= Date.now() + 86_400_000;
  }, "Date out of range");

export const statementRowSchema = z.object({
  date: isoDate,
  description: z.string().max(300),
  amount: z.number().positive().max(1_000_000_000),
  direction: z.enum(["in", "out"]),
  balance: z.number().min(-1_000_000_000).max(1_000_000_000).nullable(),
});

export const statementRowsSchema = z.array(statementRowSchema).min(1).max(5000);

export const ruleSchema = z.object({
  pattern: z.string().trim().min(3, "Use at least 3 letters").max(60).regex(/^[^\u0000-\u001f\u007f<>]*$/),
  category: z.enum(CATEGORIES),
});

export const consentSchema = z.object({
  recipient: plainText(2, 80),
  scopes: z.array(z.enum(CONSENT_SCOPES)).min(1).max(CONSENT_SCOPES.length),
  days: z.coerce.number().refine((d): d is (typeof CONSENT_DAYS)[number] => (CONSENT_DAYS as readonly number[]).includes(d)),
});

export const loanQuerySchema = z.object({
  amount: z.coerce.number().min(1000).max(100_000_000),
  rate: z.coerce.number().min(0).max(36),
  months: z.coerce.number().int().min(3).max(120),
});
