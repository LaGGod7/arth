"use client";

import { useState } from "react";
import { removeDocumentAction } from "@/app/(applicant)/documents/actions";

interface Props {
  applicationId: string;
  documentId: string;
  filename: string;
  appliedIncome: boolean;
  reviewed: boolean;
}

export function RemoveDocument({ applicationId, documentId, filename, appliedIncome, reviewed }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setPending(true);
    setError("");
    try {
      const result = await removeDocumentAction(applicationId, documentId);
      if (!result.success) setError(result.message ?? "Please try again.");
    } catch {
      setError("Could not confirm removal. Refresh the page to check the file.");
    } finally {
      setPending(false);
    }
  }

  if (!confirming) {
    return (
      <button type="button" className="rounded-xl px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
        aria-label={`Remove ${filename}`} onClick={() => setConfirming(true)}>Remove</button>
    );
  }
  return (
    <div role="group" aria-label="Confirm removal" className="w-full space-y-3 rounded-xl bg-red-50 p-3 text-sm text-red-950">
      <p className="break-words">Permanently remove <strong>{filename}</strong> from this application and cloud storage?
        {" "}This also deletes its scan results{reviewed ? " and officer review" : ""}.
        {appliedIncome && " Your confirmed application income will stay unchanged."}</p>
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={pending} className="button-secondary"
          onClick={() => { setConfirming(false); setError(""); }}>Cancel</button>
        <button type="button" disabled={pending} onClick={remove}
          className="rounded-xl bg-red-700 px-4 py-2 font-bold text-white disabled:opacity-60">
          {pending ? "Removing…" : "Remove permanently"}
        </button>
      </div>
    </div>
  );
}
