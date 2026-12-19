import Link from "next/link";
import { submitHubliDemo } from "@/app/(applicant)/hubli-actions";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { Refresh } from "@/app/demo/hubli/Refresh";
import { labels, type Review } from "@/app/demo/hubli/workflow";
import type { HubliCustomerDemo } from "@/generated/prisma/client";
import { hubliBranch } from "@/lib/hubli-demo";

export function HubliTracking({ id, schemeId, submission }: {
  id: string; schemeId: string | null; submission: HubliCustomerDemo | null;
}) {
  const review = submission?.review as Review | undefined;
  return (
    <section id="hubli" className="space-y-3 rounded-xl border border-teal-800/30 bg-teal-50 p-5">
      <p className="eyebrow">Simulation · {hubliBranch}</p>
      {submission && review ? <>
        <h2 aria-live="polite" className="text-xl font-bold">Demo status · {labels[review.stage]}</h2>
        <p className="text-sm">{submission.reference} · {submission.schemeName}</p>
        <ol className="space-y-2 border-l border-teal-800/40 pl-4">
          {review.history.map((event, index) => <li key={index} className="text-sm wrap-anywhere">
            <strong>{labels[event.stage]}</strong> · {event.note}
            <p className="text-xs text-slate-600">{new Date(event.time).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</p>
          </li>)}
        </ol>
        <p className="text-sm">Only sample checks are simulated. Your original application and documents stay separate.</p>
        <Refresh />
      </> : schemeId && <>
        <p className="text-sm">Submit a simulation from your draft. The demo officer sees a random reference and two sample checks. Your details, scheme and files stay private. No loan is issued.</p>
        <form action={submitHubliDemo.bind(null, id, schemeId)}>
          <SubmitButton pendingLabel="Submitting…">Submit demo application</SubmitButton>
        </form>
      </>}
      <div><Link className="text-sm font-semibold underline" href={"/branches?applicationId=" + encodeURIComponent(id)}>Change branch</Link></div>
    </section>
  );
}
