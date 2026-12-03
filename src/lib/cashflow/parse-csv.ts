import type { StatementRow } from "@/lib/cashflow/types";

export interface ParseError {
  line: number;
  reason: string;
}

export interface ParseResult {
  rows: StatementRow[];
  errors: ParseError[];
  openingBalance: number | null;
  closingBalance: number | null;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const HEADER_SYNONYMS = {
  date: ["date", "txn date", "transaction date", "tran date", "value date", "posting date"],
  description: ["narration", "description", "particulars", "remarks", "details", "transaction remarks", "transaction details"],
  debit: ["debit", "debits", "withdrawal", "withdrawals", "withdrawal amt", "withdrawal amount", "debit amount", "dr"],
  credit: ["credit", "credits", "deposit", "deposits", "deposit amt", "deposit amount", "credit amount", "cr"],
  amount: ["amount", "txn amount", "transaction amount"],
  type: ["type", "dr/cr", "cr/dr", "debit/credit"],
  balance: ["balance", "closing balance", "running balance", "available balance"],
} as const;

type Column = keyof typeof HEADER_SYNONYMS;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function isRealDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Accepts DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, YYYY-MM-DD, DD Mon YYYY, DD-Mon-YY. Day comes first. */
export function parseDate(raw: string): string | null {
  const text = raw.trim().replace(/\s+/g, " ");
  let year: number, month: number, day: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(text);
  if (match) {
    [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(text))) {
    day = Number(match[1]);
    month = Number(match[2]);
    year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  } else if ((match = /^(\d{1,2})[ /.-]([A-Za-z]{3})[A-Za-z]*[ /.,-]+(\d{2}|\d{4})$/.exec(text))) {
    day = Number(match[1]);
    month = MONTHS[match[2].toLowerCase()] ?? 0;
    year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  } else {
    return null;
  }
  if (!month || !isRealDate(year, month, day)) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Returns a signed number. "1,234.50", "₹1,234", "(500)" and "500 Dr" are understood. Blank returns null. */
export function parseAmount(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  let text = raw.trim();
  if (!text || text === "-") return null;
  let sign = 1;
  if (/^\(.*\)$/.test(text)) {
    sign = -1;
    text = text.slice(1, -1);
  }
  const suffix = /\b(cr|dr)\.?$/i.exec(text);
  if (suffix) {
    if (suffix[1].toLowerCase() === "dr") sign = -sign;
    text = text.slice(0, suffix.index);
  }
  text = text.replace(/₹|rs\.?|inr/gi, "").replace(/,/g, "").trim();
  if (text.startsWith("-")) {
    sign = -sign;
    text = text.slice(1);
  }
  if (!/^\d+(\.\d+)?$/.test(text)) return Number.NaN;
  return sign * Number(text);
}

function detectDelimiter(line: string): string {
  const counts = [",", ";", "\t", "|"].map((d) => [d, line.split(d).length] as const);
  return counts.sort((a, b) => b[1] - a[1])[0][0];
}

export function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function mapHeader(cells: string[]): Partial<Record<Column, number>> | null {
  const map: Partial<Record<Column, number>> = {};
  cells.forEach((cell, index) => {
    const name = cell.toLowerCase().replace(/[._]/g, " ").replace(/\s+/g, " ").trim();
    for (const column of Object.keys(HEADER_SYNONYMS) as Column[]) {
      if (map[column] === undefined && (HEADER_SYNONYMS[column] as readonly string[]).includes(name)) {
        map[column] = index;
        break;
      }
    }
  });
  const hasMoney = map.amount !== undefined || (map.debit !== undefined && map.credit !== undefined);
  return map.date !== undefined && map.description !== undefined && hasMoney ? map : null;
}

/** Parses a bank or UPI app statement exported as CSV. Bad rows are reported, never guessed. */
export function parseStatementCsv(text: string): ParseResult {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const errors: ParseError[] = [];
  const rows: (StatementRow & { line: number })[] = [];

  let headerIndex = -1;
  let columns: Partial<Record<Column, number>> | null = null;
  let delimiter = ",";
  for (let i = 0; i < lines.length && i < 40; i += 1) {
    if (!lines[i].trim()) continue;
    const candidateDelimiter = detectDelimiter(lines[i]);
    const mapped = mapHeader(splitCsvLine(lines[i], candidateDelimiter));
    if (mapped) {
      headerIndex = i;
      columns = mapped;
      delimiter = candidateDelimiter;
      break;
    }
  }
  if (!columns) {
    return {
      rows: [],
      errors: [{ line: 1, reason: "Could not find a header row with date, description and amount columns" }],
      openingBalance: null,
      closingBalance: null,
    };
  }

  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cells = splitCsvLine(line, delimiter);
    const lineNumber = i + 1;
    const dateText = cells[columns.date!] ?? "";
    const date = parseDate(dateText);
    if (!date) {
      // Footers and totals have no valid date; only complain when the row looks like data.
      if (/\d/.test(dateText)) errors.push({ line: lineNumber, reason: `Unreadable date "${dateText}"` });
      continue;
    }

    let amount: number;
    let direction: "in" | "out";
    if (columns.debit !== undefined && columns.credit !== undefined) {
      const debit = parseAmount(cells[columns.debit]);
      const credit = parseAmount(cells[columns.credit]);
      if (Number.isNaN(debit) || Number.isNaN(credit)) {
        errors.push({ line: lineNumber, reason: "Unreadable amount" });
        continue;
      }
      const hasDebit = debit !== null && debit !== 0;
      const hasCredit = credit !== null && credit !== 0;
      if (hasDebit === hasCredit) {
        errors.push({ line: lineNumber, reason: hasDebit ? "Both debit and credit are filled" : "No amount on this row" });
        continue;
      }
      amount = Math.abs((hasDebit ? debit : credit) as number);
      direction = hasDebit ? "out" : "in";
    } else {
      const value = parseAmount(cells[columns.amount!]);
      if (value === null || Number.isNaN(value) || value === 0) {
        errors.push({ line: lineNumber, reason: "Unreadable amount" });
        continue;
      }
      const typeText = columns.type !== undefined ? (cells[columns.type] ?? "").toLowerCase() : "";
      if (/^(dr|debit|d)\b/.test(typeText)) direction = "out";
      else if (/^(cr|credit|c)\b/.test(typeText)) direction = "in";
      else direction = value < 0 ? "out" : "in";
      amount = Math.abs(value);
    }

    const balanceValue = columns.balance !== undefined ? parseAmount(cells[columns.balance]) : null;
    rows.push({
      date,
      description: (cells[columns.description!] ?? "").replace(/\s+/g, " ").trim().slice(0, 300),
      amount,
      direction,
      balance: balanceValue === null || Number.isNaN(balanceValue) ? null : Math.abs(balanceValue) * (balanceValue < 0 ? -1 : 1),
      line: lineNumber,
    });
  }

  // Some banks list newest first. Put the rows in time order.
  if (rows.length > 1 && rows[0].date > rows[rows.length - 1].date) rows.reverse();

  const first = rows[0];
  const last = rows[rows.length - 1];
  const openingBalance = first && first.balance !== null ? round2(first.balance - (first.direction === "in" ? first.amount : -first.amount)) : null;
  const closingBalance = last && last.balance !== null ? last.balance : null;
  return {
    rows: rows.map((row) => ({ date: row.date, description: row.description, amount: row.amount, direction: row.direction, balance: row.balance })),
    errors,
    openingBalance,
    closingBalance,
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
