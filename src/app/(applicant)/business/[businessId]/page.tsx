import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";

import { addRuleAction, decideAgentActionAction, deleteBusinessAction, grantConsentAction, revokeConsentAction } from "@/app/(applicant)/business/actions";
import { prismaAgentStore } from "@/lib/agent/prisma-store";
import { explainChecks, monthsBetween } from "@/lib/agent/plan";
import { refreshProposals } from "@/lib/agent/service";
import type { ReminderLanguage } from "@/lib/agent/templates";
import { T } from "@/components/language/LanguageProvider";
import { AgentApprovals } from "@/components/business/AgentApprovals";
import { StatementUpload } from "@/components/business/StatementUpload";
import { LANGUAGE_COOKIE, isLocale } from "@/lib/i18n";
import { requireApplicant } from "@/lib/auth/guards";
import { BusinessNotFoundError, requireOwnedBusiness } from "@/lib/cashflow/access";
import { computeProfile } from "@/lib/cashflow/profile";
import { prismaCashflowStore } from "@/lib/cashflow/prisma-store";
import { buildLoanReport } from "@/lib/cashflow/service";
import { CATEGORIES, CATEGORY_LABELS, CONSENT_DAYS, loanQuerySchema } from "@/lib/cashflow/validation";
import { prisma } from "@/lib/prisma";

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const card = "rounded-lg border border-[#191917]/15 bg-white/80 p-4";
const field = "mt-1 w-full rounded-md border border-[#191917]/20 bg-white px-3 py-2 text-sm";

const notices: Record<string, string> = {
  "rule-saved": "Saved. Matching payments were re-sorted and your numbers updated.",
  "rule-invalid": "That rule was not saved. Use at least 3 letters and pick a category.",
  "consent-saved": "Permission recorded.",
  "consent-invalid": "Permission was not recorded. Enter who it is for and choose what to share.",
  "consent-revoked": "Permission withdrawn.",
  "delete-mismatch": "The name did not match, so nothing was deleted.",
  "slow-down": "You are doing that too fast. Please wait a few minutes.",
  "reminder-sent": "Reminder sent.",
  "reminder-rejected": "Okay, that reminder will not be sent.",
  "reminder-done": "That reminder was already handled.",
  "reminder-failed": "The reminder could not be sent. See the reason below.",
};

const verdictText = {
  comfortable: "Comfortable: the EMI fits within what your shop can safely repay.",
  tight: "Tight: possible, but little room if a month is slow.",
  stretched: "Stretched: the EMI is more than your shop usually has left over. A smaller amount or longer time may fit better.",
} as const;

const bandText = { strong: "Strong", moderate: "Moderate", "needs-review": "Needs a person to review", "insufficient-data": "Not enough data" } as const;

export default async function BusinessPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ notice?: string; amount?: string; rate?: string; months?: string }>;
}) {
  const user = await requireApplicant();
  const { businessId } = await params;
  const query = await searchParams;

  let business;
  try {
    business = await requireOwnedBusiness(user.id, businessId);
  } catch (error) {
    if (error instanceof BusinessNotFoundError) notFound();
    throw error;
  }

  const [transactions, consents, exports] = await Promise.all([
    prismaCashflowStore.listTransactions(businessId),
    prisma.consentGrant.findMany({ where: { businessId }, orderBy: { grantedAt: "desc" }, take: 10 }),
    prisma.consentAccessLog.findMany({ where: { businessId }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, action: true, fileHash: true, createdAt: true, consent: { select: { recipient: true } } } }),
  ]);
  const metrics = computeProfile(transactions);

  const loan = loanQuerySchema.safeParse({ amount: query.amount ?? 200000, rate: query.rate ?? 11, months: query.months ?? 36 });
  const loanInput = loan.success ? loan.data : { amount: 200000, rate: 11, months: 36 };
  const report = metrics ? buildLoanReport(metrics, { amount: loanInput.amount, annualRatePercent: loanInput.rate, months: loanInput.months }) : null;

  const unsorted = new Map<string, number>();
  for (const t of transactions) {
    if (t.direction === "out" && t.category === "other_expense") {
      const key = (t.counterparty ?? t.description).slice(0, 40);
      unsorted.set(key, (unsorted.get(key) ?? 0) + t.amount);
    }
  }
  const toSort = [...unsorted.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const now = new Date();

  const [owner, language] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { phone: true } }),
    cookies().then((c) => c.get(LANGUAGE_COOKIE)?.value),
  ]);
  const reminderLanguage: ReminderLanguage = isLocale(language) ? language : "en";
  const activeConsents = consents.filter((c) => !c.revokedAt && c.expiresAt > now).sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());
  const snapshot = {
      now,
      latestTransaction: metrics ? new Date(`${metrics.windowEnd}T00:00:00Z`) : null,
      monthsCovered: metrics ? monthsBetween(new Date(`${metrics.windowStart}T00:00:00Z`), new Date(`${metrics.windowEnd}T00:00:00Z`)) : 0,
      nextConsentExpiry: activeConsents[0]?.expiresAt ?? null,
      recipient: activeConsents[0]?.recipient ?? null,
    };
  await refreshProposals({
    store: prismaAgentStore,
    businessId,
    shopName: business.name,
    language: reminderLanguage,
    snapshot,
  });
  const agentActions = await prismaAgentStore.history(businessId);
  const agentSteps = explainChecks({ ...snapshot, history: agentActions });

  return (
    <div className="relative z-10 mx-auto max-w-4xl space-y-8 px-4 py-8">
      <header>
        <Link href="/business" className="text-sm text-[#1E3A2B] underline"><T>All businesses</T></Link>
        <h1 className="mt-2 font-serif text-3xl font-semibold">{business.name}</h1>
        <p className="text-sm text-[#191917]/70">{business.tradeType}{business.city ? ` · ${business.city}` : ""}</p>
      </header>

      {query.notice && notices[query.notice] ? <p role="status" className="rounded-md bg-[#1E3A2B]/10 px-3 py-2 text-sm"><T>{notices[query.notice]}</T></p> : null}

      <section aria-labelledby="up" className={card}>
        <h2 id="up" className="text-lg font-semibold"><T>1. Add a statement</T></h2>
        <p className="mb-3 mt-1 text-sm text-[#191917]/80"><T>At least 3 months, ideally 6. You will see what was read before anything is saved.</T></p>
        <StatementUpload businessId={businessId} />
      </section>

      {metrics ? (
        <>
          <section aria-labelledby="pos" className={card}>
            <h2 id="pos" className="text-lg font-semibold"><T>2. What your statement shows</T></h2>
            <p className="text-sm text-[#191917]/70">{metrics.windowStart} <T>to</T> {metrics.windowEnd} · {metrics.monthsCovered} <T>months</T> · {metrics.transactionCount} <T>transactions</T>. <T>Loans received and transfers between your own accounts are not counted as income.</T></p>
            <dl className="mt-3 grid gap-3 sm:grid-cols-4">
              {[
                ["Average money in, per month", inr.format(metrics.avgMonthlyInflow)],
                ["Left over after spending", inr.format(metrics.avgMonthlyNet)],
                ["Loan EMIs you already pay", inr.format(metrics.existingEmiMonthly)],
                ["New EMI you can comfortably carry", inr.format(metrics.affordableEmi)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-md bg-[#F7F3E9] p-3"><dt className="text-xs text-[#191917]/70"><T>{label}</T></dt><dd className="mt-1 text-lg font-semibold">{value}</dd></div>
              ))}
            </dl>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="text-xs text-[#191917]/70"><th className="py-1"><T>Month</T></th><th className="text-right"><T>In</T></th><th className="text-right"><T>Out</T></th><th className="text-right"><T>Left over</T></th></tr></thead>
                <tbody>{metrics.monthly.map((m) => (
                  <tr key={m.month} className="border-t border-[#191917]/10"><td className="py-1">{m.month}</td><td className="text-right">{inr.format(m.inflow)}</td><td className="text-right">{inr.format(m.outflow)}</td><td className="text-right">{inr.format(m.net)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>

          {toSort.length ? (
            <section aria-labelledby="sort" className={card}>
              <h2 id="sort" className="text-lg font-semibold"><T>Help us sort your spending</T></h2>
              <p className="text-sm text-[#191917]/80"><T>These payments could not be sorted automatically. Tell us what they are once, and we will remember it for future statements.</T></p>
              <ul className="mt-3 space-y-2">
                {toSort.map(([name, total]) => (
                  <li key={name}>
                    <form action={addRuleAction} className="flex flex-wrap items-center gap-2 text-sm">
                      <input type="hidden" name="businessId" value={businessId} />
                      <input type="hidden" name="pattern" value={name.toLowerCase()} />
                      <span className="min-w-0 flex-1 truncate" title={name}>{name} · {inr.format(total)}</span>
                      <select name="category" aria-label={`What is ${name}`} className="rounded-md border border-[#191917]/20 bg-white px-2 py-1">
                        {CATEGORIES.map((c) => <option key={c} value={c}><T>{CATEGORY_LABELS[c]}</T></option>)}
                      </select>
                      <button type="submit" className="rounded-md border border-[#1E3A2B] px-3 py-1 font-semibold text-[#1E3A2B]"><T>Save</T></button>
                    </form>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="loan" className={card}>
            <h2 id="loan" className="text-lg font-semibold"><T>3. Check a loan</T></h2>
            <form method="get" className="mt-2 grid gap-3 sm:grid-cols-4">
              <label className="text-sm font-medium"><T>Amount (₹)</T><input name="amount" type="number" min={1000} max={100000000} defaultValue={loanInput.amount} className={field} /></label>
              <label className="text-sm font-medium"><T>Interest % per year</T><input name="rate" type="number" min={0} max={36} step="0.1" defaultValue={loanInput.rate} className={field} /></label>
              <label className="text-sm font-medium"><T>Months to repay</T><input name="months" type="number" min={3} max={120} defaultValue={loanInput.months} className={field} /></label>
              <div className="flex items-end"><button type="submit" className="w-full rounded-md bg-[#1E3A2B] px-4 py-2 text-sm font-semibold text-white"><T>Check</T></button></div>
            </form>
            {!loan.success ? <p className="mt-2 text-sm text-[#9B2C1F]"><T>Those numbers were out of range, so a standard example is shown.</T></p> : null}
            {report ? (
              <div className="mt-4 space-y-4">
                <p className="text-sm"><strong><T>Monthly EMI</T>: {inr.format(report.affordability.emi)}.</strong> <T>{verdictText[report.affordability.verdict]}</T> <T>At this rate and time, your usual surplus supports a loan of about</T> {inr.format(report.affordability.maxLoanAtThisRate)}.</p>
                <div>
                  <p className="text-sm font-semibold"><T>Cash-flow readiness</T>: {report.score.score !== null ? <>{report.score.score} <T>out of 100</T> · </> : null}<T>{bandText[report.score.band]}</T></p>
                  <p className="text-sm text-[#191917]/80"><T>{report.score.guidance}</T></p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {report.score.reasons.map((r) => (
                      <li key={r.code} className="flex gap-2"><span aria-hidden className={r.effect === "helps" ? "text-[#1E3A2B]" : r.effect === "hurts" ? "text-[#9B2C1F]" : "text-[#191917]/50"}>{r.effect === "helps" ? "+" : r.effect === "hurts" ? "−" : "·"}</span><span><T>{r.text}</T></span></li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-[#191917]/70"><T>This score uses only your shop&apos;s money figures. It never looks at who you are, your name, gender, caste, religion, age or where you live. It never refuses anyone; the bank decides.</T></p>
                </div>
                {report.guarantee.applicable ? (
                  <p className="text-sm"><strong><T>Collateral-free loans</T>:</strong> <T>{report.guarantee.summary}</T> <a href={report.guarantee.sourceUrl} className="underline" target="_blank" rel="noopener noreferrer">CGTMSE</a></p>
                ) : null}
              </div>
            ) : null}
          </section>
        </>
      ) : null}

      <AgentApprovals businessId={businessId} actions={agentActions} hasPhone={Boolean(owner?.phone)} decide={decideAgentActionAction} steps={agentSteps} />

      <section aria-labelledby="consent" className={card}>
        <h2 id="consent" className="text-lg font-semibold"><T>4. Who may see this</T></h2>
        <p className="text-sm text-[#191917]/80"><T>Nothing is shared with a lender unless you give permission here. You can take it back at any time.</T></p>
        <form action={grantConsentAction} className="mt-3 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="businessId" value={businessId} />
          <label className="text-sm font-medium sm:col-span-2"><T>Bank or lender name</T><input name="recipient" required minLength={2} maxLength={80} className={field} autoComplete="off" /></label>
          <fieldset className="text-sm">
            <legend className="font-medium"><T>What they may see</T></legend>
            <label className="mt-1 flex items-center gap-2"><input type="checkbox" name="scopes" value="cashflow-summary" defaultChecked /> <T>Summary and score</T></label>
            <label className="flex items-center gap-2"><input type="checkbox" name="scopes" value="transactions" /> <T>Individual transactions</T></label>
          </fieldset>
          <label className="text-sm font-medium"><T>For how long</T>
            <select name="days" defaultValue="30" className={field}>{CONSENT_DAYS.map((d) => <option key={d} value={d}><T>{`${d} days`}</T></option>)}</select>
          </label>
          <div><button type="submit" className="rounded-md border border-[#1E3A2B] px-4 py-2 text-sm font-semibold text-[#1E3A2B]"><T>Give permission</T></button></div>
        </form>
        {consents.length ? (
          <ul className="mt-4 divide-y divide-[#191917]/10 text-sm">
            {consents.map((c) => {
              const state = c.revokedAt ? "Withdrawn" : c.expiresAt <= now ? "Expired" : "Active";
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{c.recipient} · {c.scopes.map((s, i) => <span key={s}>{i ? ", " : ""}<T>{s === "transactions" ? "Individual transactions" : "Summary and score"}</T></span>)} · <T>until</T> {c.expiresAt.toISOString().slice(0, 10)} · <strong><T>{state}</T></strong></span>
                  {state === "Active" && metrics ? (
                    <span className="flex gap-3">
                      <a className="underline" href={`/business/${businessId}/lender-file?consentId=${c.id}&format=pdf&amount=${loanInput.amount}&rate=${loanInput.rate}&months=${loanInput.months}`}><T>Download PDF</T></a>
                      <a className="underline" href={`/business/${businessId}/lender-file?consentId=${c.id}&format=json&amount=${loanInput.amount}&rate=${loanInput.rate}&months=${loanInput.months}`}><T>Download JSON</T></a>
                    </span>
                  ) : null}
                  {state === "Active" ? (
                    <form action={revokeConsentAction}><input type="hidden" name="businessId" value={businessId} /><input type="hidden" name="consentId" value={c.id} /><button type="submit" className="text-[#9B2C1F] underline"><T>Withdraw</T></button></form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {exports.length ? (
          <div className="mt-4">
            <h3 className="text-sm font-semibold"><T>Recent downloads</T></h3>
            <ul className="mt-1 space-y-1 text-xs text-[#191917]/80">
              {exports.map((e) => <li key={e.id}>{e.action === "EXPORT_PDF" ? "PDF" : "JSON"} <T>for</T> {e.consent.recipient} · {e.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC · <T>file code</T> {e.fileHash.slice(0, 12)}</li>)}
            </ul>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="del" className={card}>
        <h2 id="del" className="text-lg font-semibold"><T>Delete everything</T></h2>
        <p className="text-sm text-[#191917]/80"><T>Removes this business, every transaction and every permission record. This cannot be undone. Type the business name to confirm.</T></p>
        <form action={deleteBusinessAction} className="mt-3 flex flex-wrap gap-2">
          <input type="hidden" name="businessId" value={businessId} />
          <input name="confirmName" aria-label="Type the business name to confirm" required className="min-w-0 flex-1 rounded-md border border-[#191917]/20 bg-white px-3 py-2 text-sm" autoComplete="off" />
          <button type="submit" className="rounded-md bg-[#9B2C1F] px-4 py-2 text-sm font-semibold text-white"><T>Delete</T></button>
        </form>
      </section>
    </div>
  );
}
