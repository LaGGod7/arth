"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { T, useTranslate } from "@/components/language/LanguageProvider";
import { previewStatementAction, saveStatementAction, type PreviewState, type SaveState } from "@/app/(applicant)/business/actions";

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function StatementUpload({ businessId }: { businessId: string }) {
  const router = useRouter();
  const t = useTranslate();
  const [preview, previewAction, reading] = useActionState<PreviewState, FormData>(previewStatementAction, {});
  const [saved, setSaved] = useState<SaveState | null>(null);
  const [saving, startSaving] = useTransition();

  const rows = preview.rows;
  const totalIn = rows?.filter((r) => r.direction === "in").reduce((s, r) => s + r.amount, 0) ?? 0;
  const totalOut = rows?.filter((r) => r.direction === "out").reduce((s, r) => s + r.amount, 0) ?? 0;
  const dates = rows?.map((r) => r.date).sort();

  function save() {
    if (!rows) return;
    startSaving(async () => {
      const result = await saveStatementAction(businessId, rows, preview.provider ? "STATEMENT_EXTRACT" : "CSV_UPLOAD");
      setSaved(result);
      if (!result.error) router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <form action={previewAction} onChange={() => setSaved(null)} className="space-y-3">
        <input type="hidden" name="businessId" value={businessId} />
        <input type="file" name="statement" accept=".csv,.pdf,.png,.jpg,.jpeg,text/csv,application/pdf,image/png,image/jpeg" required className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-[#1E3A2B] file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white" />
        <p className="text-xs text-[#191917]/70"><T>Best: a CSV downloaded from your bank or UPI app. PDFs and photos can also be read by an AI service.</T></p>
        <label className="flex items-start gap-2 text-xs">
          <input type="checkbox" name="aiConsent" className="mt-0.5" />
          <span><T>Only for PDF or photo: I allow an outside AI service (Google Gemini or Groq) to read this file. It may keep what it reads. Do not tick this for real statements until your lender or mentor has approved it.</T></span>
        </label>
        <button type="submit" disabled={reading} className="rounded-md border border-[#1E3A2B] px-4 py-2 text-sm font-semibold text-[#1E3A2B] hover:bg-[#1E3A2B]/5 disabled:opacity-60">
          {reading ? <T>Reading…</T> : <T>Read statement</T>}
        </button>
      </form>

      {preview.error ? <p role="alert" className="text-sm text-[#9B2C1F]">{t(preview.error)}</p> : null}

      {preview.parseErrors?.length ? (
        <details className="text-xs text-[#191917]/80">
          <summary>{t(`${preview.parseErrors.length} row(s) could not be read and were skipped`)}</summary>
          <ul className="mt-1 list-disc pl-5">
            {preview.parseErrors.map((e) => <li key={e.line}>{t(`Line ${e.line}: ${e.reason}`)}</li>)}
          </ul>
        </details>
      ) : null}

      {rows && dates ? (
        <div className="rounded-lg border border-[#191917]/15 bg-white p-4">
          <p className="text-sm font-semibold"><T>Check before saving</T>: {preview.fileName}</p>
          <p className="mt-1 text-sm">
            {rows.length} <T>transactions</T> · {dates[0]} <T>to</T> {dates[dates.length - 1]} · <T>Money in</T> {inr.format(totalIn)} · <T>money out</T> {inr.format(totalOut)}.
            {preview.provider ? <> <T>Read by an AI service, so please check the rows below.</T></> : null}
          </p>
          <div className="mt-3 max-h-64 overflow-auto rounded border border-[#191917]/10">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#F7F3E9]"><tr><th className="p-2"><T>Date</T></th><th className="p-2"><T>Narration</T></th><th className="p-2 text-right"><T>In</T></th><th className="p-2 text-right"><T>Out</T></th></tr></thead>
              <tbody>
                {rows.slice(0, 25).map((r, i) => (
                  <tr key={i} className="border-t border-[#191917]/10">
                    <td className="p-2 whitespace-nowrap">{r.date}</td>
                    <td className="p-2 max-w-[22rem] truncate">{r.description}</td>
                    <td className="p-2 text-right">{r.direction === "in" ? inr.format(r.amount) : ""}</td>
                    <td className="p-2 text-right">{r.direction === "out" ? inr.format(r.amount) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 25 ? <p className="mt-1 text-xs text-[#191917]/70">{t(`Showing the first 25 of ${rows.length}.`)}</p> : null}
          <button type="button" onClick={save} disabled={saving || (saved !== null && !saved.error)} className="mt-3 rounded-md bg-[#1E3A2B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16301f] disabled:opacity-60">
            {saving ? <T>Saving…</T> : <T>These look right, save them</T>}
          </button>
        </div>
      ) : null}

      {saved?.error ? <p role="alert" className="text-sm text-[#9B2C1F]">{t(saved.error)}</p> : null}
      {saved && !saved.error ? <p role="status" className="text-sm text-[#1E3A2B]">{t(`Saved ${saved.inserted} new transactions${saved.duplicates ? `; ${saved.duplicates} were already saved and were skipped` : ""}.`)}</p> : null}
    </div>
  );
}
