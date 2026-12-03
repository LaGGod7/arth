import type { StatementRow } from "@/lib/cashflow/types";

/**
 * Made-up shops for the demo. Names, handles and amounts are invented; no real person or account is used.
 * The generator is deterministic, so the same shop always produces the same statement.
 */

export interface ShopSpec {
  id: string;
  name: string;
  trade: string;
  seed: number;
  openingBalance: number;
  salesPerDay: [number, number];
  ticket: [number, number];
  /** Number of different regular customers. Small means a few payers carry the business. */
  customerPool: number;
  weekendBoost: number;
  monthFactor: Record<string, number>;
  cashDepositWeekly: [number, number];
  rent: number;
  wages: number;
  utilities: number;
  stockPerMonth: number;
  stockRange: [number, number];
  existingEmi: number;
  withdrawalWeekly: [number, number];
}

export const SYNTHETIC_START = "2026-06-01";
export const SYNTHETIC_END = "2026-11-30";

export const SYNTHETIC_SHOPS: ShopSpec[] = [
  {
    id: "lakshmi-kirana",
    name: "Lakshmi Kirana Store",
    trade: "Grocery retail",
    seed: 1101,
    openingBalance: 60_000,
    salesPerDay: [22, 34],
    ticket: [40, 520],
    customerPool: 140,
    weekendBoost: 1.25,
    monthFactor: { "2026-10": 1.18, "2026-11": 1.12 },
    cashDepositWeekly: [8_000, 14_000],
    rent: 9_000,
    wages: 9_000,
    utilities: 3_000,
    stockPerMonth: 4,
    stockRange: [42_000, 60_000],
    existingEmi: 0,
    withdrawalWeekly: [5_000, 9_000],
  },
  {
    id: "meena-tailoring",
    name: "Meena Tailoring Works",
    trade: "Tailoring and alterations",
    seed: 2202,
    openingBalance: 25_000,
    salesPerDay: [2, 4],
    ticket: [200, 1600],
    customerPool: 18,
    weekendBoost: 1.1,
    monthFactor: { "2026-07": 0.7, "2026-08": 0.75, "2026-10": 1.4, "2026-11": 1.2 },
    cashDepositWeekly: [2_000, 5_000],
    rent: 5_500,
    wages: 10_000,
    utilities: 1_400,
    stockPerMonth: 3,
    stockRange: [12_000, 20_000],
    existingEmi: 0,
    withdrawalWeekly: [1_000, 2_000],
  },
  {
    id: "sai-tea-stall",
    name: "Sai Tea and Snacks",
    trade: "Tea stall",
    seed: 3303,
    openingBalance: 8_000,
    salesPerDay: [30, 48],
    ticket: [10, 80],
    customerPool: 300,
    weekendBoost: 0.85,
    monthFactor: { "2026-07": 0.8, "2026-08": 0.78, "2026-10": 1.05 },
    cashDepositWeekly: [1_500, 3_000],
    rent: 4_500,
    wages: 6_000,
    utilities: 900,
    stockPerMonth: 5,
    stockRange: [3_500, 6_500],
    existingEmi: 4_200,
    withdrawalWeekly: [2_000, 3_500],
  },
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["ASHA", "RAVI", "KAVITA", "SURESH", "LATA", "MAHESH", "GEETA", "ANIL", "SUNITA", "PRAKASH", "ROHINI", "VIJAY", "NANDA", "SANJAY", "PUSHPA", "RAMESH", "SHOBHA", "KIRAN", "MANJU", "DEEPAK"];
const LAST = ["PATIL", "KULKARNI", "NAIK", "JADHAV", "HEGDE", "SHETTY", "DESAI", "MULLA", "GOUDAR", "BHAT", "MORE", "PAWAR"];
const HANDLES = ["okaxis", "ybl", "oksbi", "paytm", "okhdfcbank", "ibl"];
const SUPPLIERS = ["SHREE WHOLESALE TRADERS", "ANNAPURNA DISTRIBUTORS", "KRISHNA AGENCY", "BALAJI STORES"];

function dayList(start: string, end: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${start}T00:00:00Z`); t <= Date.parse(`${end}T00:00:00Z`); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

export interface SyntheticStatement {
  rows: StatementRow[];
  openingBalance: number;
  closingBalance: number;
}

export function generateShopStatement(spec: ShopSpec, start = SYNTHETIC_START, end = SYNTHETIC_END): SyntheticStatement {
  const rand = mulberry32(spec.seed);
  const between = (min: number, max: number) => min + rand() * (max - min);
  const whole = (min: number, max: number) => Math.round(between(min, max));
  const code = () => String(whole(100_000_000_000, 999_999_999_999));
  const customers = Array.from({ length: spec.customerPool }, () => `${FIRST[whole(0, FIRST.length - 1)]} ${LAST[whole(0, LAST.length - 1)]}`);
  const pickCustomer = () => customers[Math.min(customers.length - 1, Math.floor(Math.pow(rand(), 1.6) * customers.length))];

  let balance = spec.openingBalance;
  const rows: StatementRow[] = [];
  const push = (date: string, description: string, amount: number, direction: "in" | "out") => {
    let value = Math.round(amount);
    if (direction === "out") value = Math.min(value, Math.floor(balance));
    if (value <= 0) return;
    balance += direction === "in" ? value : -value;
    rows.push({ date, description, amount: value, direction, balance: Math.round(balance * 100) / 100 });
  };

  const days = dayList(start, end);
  const stockDays = new Map<string, number[]>();
  for (const month of new Set(days.map((d) => d.slice(0, 7)))) {
    stockDays.set(month, Array.from({ length: spec.stockPerMonth }, () => whole(3, 27)).sort((a, b) => a - b));
  }

  for (const date of days) {
    const month = date.slice(0, 7);
    const day = Number(date.slice(8));
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const factor = (spec.monthFactor[month] ?? 1) * (weekday === 0 || weekday === 6 ? spec.weekendBoost : 1);

    if (day === 1 && spec.rent) push(date, `NEFT DR RENT PAYMENT LANDLORD ${month}`, spec.rent, "out");
    if (day === 5 && spec.wages) push(date, `NEFT DR SALARY STAFF ${month}`, spec.wages, "out");
    if (day === 10 && spec.existingEmi) push(date, "NACH DR LOAN EMI MICRO FINANCE", spec.existingEmi, "out");
    if (day === 12) push(date, "UPI/DR/ELECTRICITY BILL/BESCOM", spec.utilities * between(0.9, 1.15), "out");
    for (const stockDay of stockDays.get(month) ?? []) {
      if (stockDay === day) {
        const supplier = SUPPLIERS[whole(0, SUPPLIERS.length - 1)];
        push(date, `UPI/DR/${code()}/${supplier}/okaxis/Stock`, between(...spec.stockRange), "out");
      }
    }

    const sales = Math.max(0, Math.round(between(...spec.salesPerDay) * factor));
    for (let i = 0; i < sales; i += 1) {
      const handle = HANDLES[whole(0, HANDLES.length - 1)];
      push(date, `UPI/CR/${code()}/${pickCustomer()}/${handle}/Payment`, between(...spec.ticket), "in");
    }

    if (weekday === 1) push(date, "CASH DEPOSIT CDM", between(...spec.cashDepositWeekly), "in");
    if (weekday === 6) push(date, "ATM CASH WD", between(...spec.withdrawalWeekly), "out");
  }

  return { rows, openingBalance: spec.openingBalance, closingBalance: Math.round(balance * 100) / 100 };
}

function ddmmyyyy(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** The bank-style CSV a shop owner would download. */
export function statementToCsv(rows: StatementRow[]): string {
  const lines = ["Date,Narration,Debit,Credit,Balance"];
  for (const row of rows) {
    const narration = `"${row.description.replace(/"/g, '""')}"`;
    lines.push(
      [ddmmyyyy(row.date), narration, row.direction === "out" ? row.amount.toFixed(2) : "", row.direction === "in" ? row.amount.toFixed(2) : "", (row.balance ?? 0).toFixed(2)].join(","),
    );
  }
  return lines.join("\n");
}
