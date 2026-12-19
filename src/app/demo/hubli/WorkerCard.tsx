import { hostedCase } from "./hosted";
import { Refresh } from "./Refresh";
import { labels, schemes } from "./workflow";

export async function WorkerCard() {
  const demo = await hostedCase().catch(() => null);
  if (!demo) return <p role="status">Hubli demo temporarily unavailable.</p>;
  const { file, pin } = demo;
  return (
    <section className="rounded-lg border border-teal-800/25 bg-teal-50 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Simulation · Arth Demo Bank — Hubli Branch</p>
          <h2 className="mt-1 text-xl font-bold">Meera Patil · {labels[file.stage]}</h2>
          <p className="mt-1 text-sm">{file.reference} · {file.stage === "DRAFT" ? "Sample application" : schemes[file.scheme].name} · {file.verified.length}/2 verified</p>
          <p className="mt-1 text-sm wrap-anywhere">{file.history.at(-1)?.note}</p>
        </div>
        <Refresh />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <a className="button-primary" href="/demo/hubli/asha">{file.stage === "DRAFT" ? "Assist and submit" : "Track demo case"}</a>
        <a className="button-secondary" target="_blank" rel="noopener" href="/demo/hubli">Applicant view ↗</a>
        <a className="button-secondary" target="_blank" rel="noopener" href="/demo/hubli/officer">Officer desk ↗</a>
        <details className="text-sm"><summary className="cursor-pointer">Demo officer PIN</summary><strong>{pin}</strong></details>
      </div>
    </section>
  );
}
