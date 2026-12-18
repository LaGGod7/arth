"use client";

import { useRef, useState } from "react";
import { confirmDocumentExtractionAction, loadCertificateAction } from "@/app/(applicant)/documents/actions";
import { reviewedFields, selectedField, type CertificateKind, type ReviewFields } from "@/lib/certificate-fields";

interface Props {
  applicationId: string;
  documentId: string;
  kind: CertificateKind;
}

export function CertificateScanner({ applicationId, documentId, kind }: Props) {
  const [language, setLanguage] = useState("kan+eng");
  const [transcript, setTranscript] = useState("");
  const textBox = useRef<HTMLTextAreaElement>(null);
  const [fields, setFields] = useState<ReviewFields | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const income = kind === "income";

  function fill(target: keyof ReviewFields) {
    const box = textBox.current;
    if (!fields || !box) return;
    const value = selectedField(box.value.slice(box.selectionStart, box.selectionEnd), target, kind);
    if (!value) {
      setMessage("Highlight just the value in the scanned text, then choose the matching field.");
      return;
    }
    setFields({ ...fields, [target]: value });
    setMessage("Field updated. Check the value against the original before confirming.");
  }

  async function scan() {
    setBusy(true);
    setMessage("Opening your saved certificate…");
    try {
      const file = await loadCertificateAction(applicationId, documentId);
      if (!file) throw new Error("File unavailable");
      const { scanCertificate } = await import("@/lib/local-ocr");
      const result = await scanCertificate(new Blob([file.bytes], { type: file.mimeType }), kind, language, setMessage);
      setFields(result.fields);
      setTranscript(result.transcript);
      const missing = [!result.fields.name && "holder’s name", !result.fields.value && (income ? "income" : "category")].filter(Boolean);
      setMessage(missing.length
        ? "Could not read the " + missing.join(" or ") + ". Check the scanned text below or try another language."
        : "Check the details against your certificate before confirming. Leave expiry blank if no date is printed.");
    } catch {
      setMessage("Could not scan this file. Check the download, retry or enter details manually.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!fields || !reviewedFields(kind, fields)) {
      setMessage("Check your name, certificate details and date. Enter income in rupees without commas.");
      return;
    }
    setBusy(true);
    setMessage("Saving…");
    try {
      if (!await confirmDocumentExtractionAction(applicationId, documentId, fields)) {
        setMessage("Could not confirm these details. Refresh the page and check the document status.");
      } else setMessage("Details confirmed.");
    } catch {
      setMessage("Could not save. Check your connection and retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full space-y-3 text-sm">
      <p className="text-slate-600">Scanning runs on this device using your saved upload. Only the fields you confirm are saved.</p>
      {!fields ? (
        <div className="flex flex-wrap items-center gap-2">
          <label className="w-full">Choose the language printed on your certificate
          <select aria-label="Certificate language" className="field" disabled={busy}
            value={language} onChange={event => setLanguage(event.target.value)}>
            <option value="eng">English</option>
            <option value="kan+eng">Kannada + English</option>
            <option value="hin+eng">Hindi + English</option>
          </select>
          </label>
          <button type="button" className="button-secondary" disabled={busy} onClick={scan}>Scan on device</button>
          <button type="button" className="underline" disabled={busy} onClick={() => {
            setFields({ name: "", value: "", expiry: "" });
            setMessage("Enter the details exactly as printed on your document.");
          }}>Enter manually</button>
        </div>
      ) : null}
      <p role="status" className="text-slate-700">{message}</p>
      {transcript && (
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer font-semibold">Show scanned text on this device</summary>
          <p className="my-2">Highlight a value, then choose where to put it.</p>
          <textarea ref={textBox} readOnly aria-label="Scanned certificate text" className="h-44 w-full p-2" value={transcript} />
          <div className="mt-2 flex flex-wrap gap-3">
            <button type="button" disabled={busy} className="underline" onClick={() => fill("name")}>Use as name</button>
            <button type="button" disabled={busy} className="underline" onClick={() => fill("value")}>Use as {income ? "income" : "category"}</button>
            <button type="button" disabled={busy} className="underline" onClick={() => fill("expiry")}>Use as expiry</button>
          </div>
        </details>
      )}
      {fields && (
        <form onSubmit={event => { event.preventDefault(); void save(); }}>
          <fieldset disabled={busy} className="space-y-3">
            <label className="block">Certificate holder
              <input className="field" required maxLength={200} value={fields.name}
                onChange={event => setFields({ ...fields, name: event.target.value })} />
            </label>
            <label className="block">{income ? "Annual income (₹)" : "Caste or category"}
              <input className="field" required maxLength={200} inputMode={income ? "decimal" : "text"}
                value={fields.value} onChange={event => setFields({ ...fields, value: event.target.value })} />
            </label>
            <label className="block">Valid until (if printed)
              <input className="field" type="date" value={fields.expiry}
                onChange={event => setFields({ ...fields, expiry: event.target.value })} />
            </label>
            {!fields.expiry && /valid for (?:one|1) year from (?:the )?date of issue/i.test(transcript.replace(/\s+/g, " ")) && (
              <p>The scan says this certificate is valid for one year from issue. Leave this optional field blank unless you can confirm the expiry date.</p>
            )}
            <div className="flex flex-wrap gap-3">
              <button type="submit" className="button-primary">{income ? "Confirm and apply income" : "Confirm details"}</button>
              <button type="button" className="button-secondary" onClick={() => { setFields(null); setTranscript(""); setMessage(""); }}>Discard and rescan</button>
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}
