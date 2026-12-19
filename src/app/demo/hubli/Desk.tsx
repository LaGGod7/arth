import Link from "next/link";
import { CustomerInbox } from "./CustomerInbox";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { change, signIn, signOut } from "./actions";
import { Refresh } from "./Refresh";
import { isOfficer, demoSettings } from "./store";
import { certificates, labels, schemes, type Case } from "./workflow";

export async function Desk({ officer = false, assisted = false, error, reference }: { officer?: boolean; assisted?: boolean; error?: string; reference?: string }) {
  const demo = await demoSettings();
  const unlocked = !officer || await isOfficer(demo.session);
  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-4 pt-7 pb-24">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow uppercase">Arth Demo Bank · Hubli Branch</p>
          <h1 className="mt-1 text-3xl font-bold">{officer ? "Officer desk" : assisted ? "ASHA assisted application" : "My application"}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
          {!demo.local && <Link href="/asha-worker" className="underline">ASHA dashboard</Link>}
          {assisted && <a href="/demo/hubli" target="_blank" rel="noopener" className="underline">Applicant view ↗</a>}
          <a className="button-secondary" target="_blank" rel="noopener" href={officer ? "/demo/hubli" : "/demo/hubli/officer"}>
            {officer ? "Applicant view ↗" : "Officer desk ↗"}
          </a>
          {officer && unlocked && <form action={signOut}><button className="underline">Lock officer desk</button></form>}
        </div>
      </header>
      <p className="rounded-md bg-amber-100 px-4 py-3 text-sm text-amber-950">
        Simulation · Sample documents only. No bank receives this file or releases funds.
      </p>
      {error && <p role="alert" className="text-red-800">{error === "pin" ? "Incorrect officer PIN." : "Change skipped. Check the current status and try again."}</p>}
      {officer && unlocked && !demo.local && <>
        <CustomerInbox search={reference} />
        <h2 className="text-xl font-bold">ASHA sample case</h2>
      </>}
      {!unlocked ? (
        <form action={signIn} className="panel mx-auto max-w-md space-y-5">
          <label className="block font-bold">Officer PIN
            <input name="pin" autoComplete="off" type="password" inputMode="numeric" required className="field" />
          </label>
          <p className="text-sm">{demo.local ? "Use the PIN printed in the terminal when the demo started." : "Open Demo officer PIN on the ASHA dashboard."}</p>
          <SubmitButton>Sign in</SubmitButton>
        </form>
      ) : <Application file={demo.file} officer={officer} assisted={assisted} />}
    </main>
  );
}

function Application({ file, officer, assisted }: { file: Case; officer: boolean; assisted: boolean }) {
  const { reference, history, stage, verified } = file;
  const action = (name: string) => change.bind(null, reference + "-" + history.length, name);
  const scheme = schemes[file.scheme];
  const waiting = officer && stage === "DRAFT";
  const reviewing = officer && stage === "UNDER_REVIEW";
  return (
    <>
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-[#173c2c] p-6 text-white">
        <div aria-live="polite">
          <p className="font-mono text-sm text-white/80">{reference} · Hubli, Karnataka</p>
          <h2 className="mt-1 text-3xl font-bold text-[#dfff45]">{waiting ? "Inbox empty" : labels[stage]}</h2>
          <p className="mt-2 text-sm">{waiting ? "New submissions will appear here automatically." :
            stage === "DRAFT" ? "Select a scheme and submit your sample file." :
            stage === "SUBMITTED" ? "Awaiting officer review" :
            stage === "UNDER_REVIEW" ? verified.length + " of 2 certificates verified" :
            stage === "APPROVED" ? "Demo approval recorded" : history.at(-1)?.note}</p>
        </div>
        <Refresh />
      </section>
      {!waiting && <div className="grid items-start gap-5 md:grid-cols-[1.35fr_1fr]">
        <section className="panel space-y-5">
          <div>
            <h2 className="text-xl font-bold">Meera Patil</h2>
            <p className="mt-1 text-sm text-slate-600">Tailoring · Age 30 · Hubli · Annual income ₹1,50,000</p>
          </div>
          {stage !== "DRAFT" && <div>
            <p className="font-bold">{scheme.name} · {scheme.amount}</p>
            <p className="text-sm">{scheme.purpose}</p>
          </div>}
          <h3 className="font-bold">Sample certificates</h3>
          {certificates.map((name, i) => (
            <div key={name} className="border-t border-black/15 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold">{name}</summary>
                  <p className="mt-2">Meera Patil · Dharwad district</p>
                  <p>{i === 0 ? "Annual income ₹1,50,000" : "Category OBC"}</p>
                  <p className="text-xs text-slate-500">Sample record HBL-0{i + 1}</p>
                </details>
                {verified.includes(name) ? <strong className="text-sm text-teal-800">✓ Verified</strong> :
                  reviewing ? <form action={action("verify")}>
                    <input type="hidden" name="value" value={name} />
                    <SubmitButton className="button-secondary">Verify</SubmitButton>
                  </form> : <span className="text-sm text-slate-600">{stage === "DRAFT" ? "Attached" : "Unverified"}</span>}
              </div>
            </div>
          ))}
          {stage === "DRAFT" && <form key={reference} action={action(assisted ? "assist" : "submit")} className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="mb-2 font-bold">Select loan scheme</legend>
              {Object.entries(schemes).map(([key, item]) => (
                <label key={key} className="flex cursor-pointer gap-3 rounded-md border border-black/20 p-3 text-sm has-checked:border-teal-800 has-checked:bg-teal-50">
                  <input required type="radio" name="value" value={key} defaultChecked={file.scheme === key} />
                  <span><strong>{item.name} · {item.amount}</strong><br />{item.purpose}</span>
                </label>
              ))}
            </fieldset>
            <label className="block text-sm font-semibold">Application branch
              <select name="branch" className="field" defaultValue="" required>
                <option value="" disabled>Choose branch</option>
                <option value="hubli">Arth Demo Bank — Hubli Branch</option>
              </select>
            </label>
            <SubmitButton pendingLabel="Submitting…">Submit application</SubmitButton>
          </form>}
          {officer && (stage === "SUBMITTED" || stage === "REJECTED") &&
            <form action={action("UNDER_REVIEW")}><SubmitButton>{stage === "SUBMITTED" ? "Start review" : "Reopen review"}</SubmitButton></form>}
          {reviewing && <div className="space-y-3">
            <form action={action("APPROVED")}>
              <SubmitButton disabled={verified.length !== certificates.length}>Approve application</SubmitButton>
            </form>
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-red-800">Reject application</summary>
              <form action={action("REJECTED")} className="mt-3 space-y-3">
                <label>Reason shown to applicant<textarea name="value" className="field" required maxLength={240} /></label>
                <SubmitButton className="button-secondary">Confirm rejection</SubmitButton>
              </form>
            </details>
          </div>}
        </section>
        <section className="panel">
          <h2 className="text-xl font-bold">Status history</h2>
          {!history.length && <p className="mt-4 text-sm text-slate-600">Track your submission and officer decisions here.</p>}
          <ol className="mt-4">
            {history.map((event, i) => <li key={i} className="relative ml-1 border-l border-teal-800/30 pb-5 pl-5">
              <span className="absolute top-2 -left-1.5 size-3 rounded-full bg-teal-800" />
              <p className="font-semibold">{labels[event.stage]}</p>
              <p className="text-sm wrap-anywhere">{event.note}</p>
              <time className="text-xs text-slate-500">{new Date(event.time).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</time>
            </li>)}
          </ol>
        </section>
      </div>}
      {officer && !waiting && <details className="text-sm">
        <summary className="cursor-pointer">Reset demo</summary>
        <form action={action("reset")} className="mt-3 space-y-3">
          <p>This clears the sample case and history for all three views.</p>
          <SubmitButton className="button-secondary">Start fresh demo</SubmitButton>
        </form>
      </details>}
    </>
  );
}
