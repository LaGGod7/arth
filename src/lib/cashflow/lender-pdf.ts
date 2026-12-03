import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

import type { LenderFile } from "@/lib/cashflow/lender-file";
import { CATEGORY_LABELS, type Category } from "@/lib/cashflow/validation";

const W = 595.28;
const H = 841.89;
const M = 48;
const INK = rgb(0.1, 0.1, 0.09);
const GREEN = rgb(0.12, 0.23, 0.17);
const MUTED = rgb(0.4, 0.4, 0.38);
const TINT = rgb(0.97, 0.95, 0.91);

/** Standard PDF fonts cannot draw characters outside Latin-1 (for example Kannada or the rupee sign). */
export function pdfSafe(value: string): string {
  return Array.from(value.normalize("NFC"))
    .map((ch) => {
      const code = ch.codePointAt(0)!;
      return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) ? ch : code === 0x20b9 ? "Rs" : "?";
    })
    .join("");
}

const inr = (n: number) => `INR ${Math.round(n).toLocaleString("en-IN")}`;
const pct = (n: number | null) => (n === null ? "not available" : `${Math.round(n * 100)}%`);

function wrap(text: string, font: PDFFont, size: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of pdfSafe(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= max) line = next;
    else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const BAND: Record<string, string> = { strong: "Strong", moderate: "Moderate", "needs-review": "Needs a person to review", "insufficient-data": "Not enough data" };

export async function createLenderPdf(file: LenderFile): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("Cash-flow summary for lender");
  doc.setProducer("Arth");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([W, H]);
  let y = H - M;

  const space = (h: number) => {
    if (y - h >= M + 20) return;
    page = doc.addPage([W, H]);
    y = H - M;
  };
  const line = (text: string, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; x?: number; gap?: number } = {}) => {
    const size = o.size ?? 10;
    const font = o.font ?? regular;
    for (const part of wrap(text, font, size, W - M * 2 - (o.x ?? 0))) {
      space(size + 4);
      page.drawText(part, { x: M + (o.x ?? 0), y, size, font, color: o.color ?? INK });
      y -= size + 3;
    }
    y -= o.gap ?? 2;
  };
  const heading = (text: string, need = 40) => {
    space(need);
    y -= 8;
    page.drawRectangle({ x: M, y: y - 5, width: W - M * 2, height: 20, color: TINT });
    page.drawText(pdfSafe(text), { x: M + 6, y, size: 11, font: bold, color: GREEN });
    y -= 24;
  };
  const row = (cells: string[], widths: number[], o: { bold?: boolean } = {}) => {
    space(14);
    let x = M;
    cells.forEach((cell, i) => {
      const font = o.bold ? bold : regular;
      const text = pdfSafe(cell);
      const tw = font.widthOfTextAtSize(text, 9);
      page.drawText(text, { x: i === 0 ? x : x + widths[i] - tw - 6, y, size: 9, font, color: INK });
      x += widths[i];
    });
    y -= 13;
  };

  line("Cash-flow summary", { size: 20, font: bold, color: GREEN, gap: 4 });
  line(`${file.business.name} · ${file.business.tradeType}${file.business.city ? ` · ${file.business.city}` : ""}`, { size: 12, font: bold });
  line(`Prepared for ${file.sharedWith}. Shared by the business owner with permission valid until ${file.consentValidUntil.slice(0, 10)}. Generated ${file.generatedAt.slice(0, 10)}.`, { size: 9, color: MUTED });

  heading("What the statements show");
  line(`${file.period.from} to ${file.period.to} · ${file.period.months} months · ${file.period.transactionCount} transactions reviewed by the owner.`);
  const s = file.summary;
  const widths = [250, 240];
  [
    ["Average money in per month", inr(s.avgMonthlyInflow)],
    ["Weakest month, money in", inr(s.worstMonthInflow)],
    ["Average money out per month", inr(s.avgMonthlyOutflow)],
    ["Average left over per month", inr(s.avgMonthlyNet)],
    ["Loan EMIs already being paid", inr(s.existingEmiMonthly)],
    ["Days with money coming in", pct(s.activeDaysRatio)],
    ["Variation in monthly takings", pct(s.inflowVariation)],
    ["Largest single payer's share", pct(s.topPayerShare)],
  ].forEach((r) => row(r, widths));

  heading("Month by month", 120);
  const mw = [110, 125, 125, 130];
  row(["Month", "Money in", "Money out", "Left over"], mw, { bold: true });
  file.monthly.forEach((m) => row([m.month, inr(m.inflow), inr(m.outflow), inr(m.net)], mw));

  heading("Loan being considered");
  const l = file.loanRequest;
  line(`${inr(l.amount)} at ${l.annualRatePercent}% a year over ${l.months} months. Monthly EMI ${inr(l.monthlyEmi)}.`);
  line(`Fit: ${file.affordability.verdict}. EMI the business can comfortably carry: ${inr(file.affordability.comfortableEmi)}. Largest loan this supports at this rate and period: ${inr(file.affordability.largestLoanAtThisRate)}.`);

  heading("Cash-flow readiness");
  line(`${file.readiness.score !== null ? `${file.readiness.score} out of 100 · ` : ""}${BAND[file.readiness.band] ?? file.readiness.band}`, { font: bold, size: 11 });
  line(file.readiness.guidance);
  file.readiness.reasons.forEach((r) => line(`${r.effect === "helps" ? "+" : r.effect === "hurts" ? "-" : "·"} ${r.text}`, { size: 9, x: 8 }));

  if (file.creditGuarantee.applicable) {
    heading("Collateral-free lending");
    line(file.creditGuarantee.summary, { size: 9 });
    line(`Source: ${file.creditGuarantee.sourceUrl}`, { size: 8, color: MUTED });
  }

  heading("Spending and income by type", 110);
  const cw = [250, 120, 120];
  row(["Type", "Direction", "Total"], cw, { bold: true });
  file.categoryTotals.slice(0, 14).forEach((c) => row([CATEGORY_LABELS[c.category as Category] ?? c.category, c.direction === "in" ? "Money in" : "Money out", inr(c.total)], cw));

  heading("How this was prepared");
  file.method.forEach((m) => line(`• ${m}`, { size: 9 }));
  if (file.transactions) line(`The full transaction list is in the JSON file shared with this summary (${file.transactions.length} rows).`, { size: 9 });
  y -= 6;
  line(`Integrity code (sha256): ${file.integrity.hash}`, { size: 7, color: MUTED });
  line("If any figure in the JSON file is changed, this code will no longer match.", { size: 7, color: MUTED });

  doc.getPages().forEach((p, i, all) => {
    p.drawText(`Page ${i + 1} of ${all.length}`, { x: W - M - 50, y: 28, size: 8, font: regular, color: MUTED });
    p.drawText(`Arth · ${pdfSafe(file.business.name)}`, { x: M, y: 28, size: 8, font: regular, color: MUTED });
  });
  return doc.save();
}
