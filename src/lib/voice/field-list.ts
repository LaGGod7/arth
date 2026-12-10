/**
 * The facts the eligibility form needs, in the order a person can say them. Plain data, safe for the browser.
 * `required` means the form cannot be sent without it; the rest only sharpen the scheme matches.
 */
export type SpokenFieldKey = "trade" | "category" | "age" | "gender" | "amount" | "income" | "newVenture";

export interface SpokenFieldInfo {
  key: SpokenFieldKey;
  label: string;
  required: boolean;
  say: string;
}

export const SPOKEN_FIELDS: readonly SpokenFieldInfo[] = [
  { key: "trade", label: "What you do (trade)", required: false, say: "“I run a tailoring shop”" },
  { key: "category", label: "Kind of work", required: true, say: "shop or trading, a service, or making goods in a workshop" },
  { key: "age", label: "Your age", required: true, say: "“I am 35 years old”" },
  { key: "gender", label: "Your gender", required: true, say: "“I am a woman” or “I am a man”" },
  { key: "amount", label: "Loan amount you need", required: false, say: "“I need a loan of 1.5 lakh rupees”" },
  { key: "income", label: "Yearly family income", required: false, say: "“My family income is 2.4 lakh a year”" },
  { key: "newVenture", label: "New or already running", required: false, say: "“I am starting a new business” or “my shop is already running”" },
] as const;

export type FieldCoverage = Record<SpokenFieldKey, boolean>;

export const EMPTY_COVERAGE: FieldCoverage = {
  trade: false, category: false, age: false, gender: false, amount: false, income: false, newVenture: false,
};
