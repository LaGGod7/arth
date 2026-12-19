import { SubmitButton } from "@/components/forms/SubmitButton";
import { prisma } from "@/lib/prisma";
import { certificates, labels, type Review } from "./workflow";
import { decideCustomer } from "./actions";

// Rendered only after the hosted worker and officer PIN checks in Desk.
// Never send a customer's application, scheme, profile or uploads to this view.
export async function CustomerInbox({ search }: { search?: string }) {
  const reference = typeof search === "string" ? search.trim().toUpperCase().slice(0, 24) : "";
  const rows = await prisma.hubliCustomerDemo.findMany({
    where: reference ? { reference } : undefined,
    select: { reference: true, review: true, revision: true },
    orderBy: { createdAt: "desc" }, take: 20,
  });
  return (
    <section className="panel space-y-3">
      <h2 className="text-xl font-bold">Customer demo submissions</h2>
      <p className="text-sm">Latest 20 simulations. Match the reference on the customer’s screen. Only sample checks are available here.</p>
      <form method="get" className="flex flex-wrap items-center gap-3">
        <input className="field min-w-0 flex-1" aria-label="Customer reference" name="reference" placeholder="HBL-…" defaultValue={reference} maxLength={24} />
        <button className="button-secondary">Find reference</button>
      </form>
      {!rows.length && <p className="text-sm">No matching submissions.</p>}
      {rows.map(row => {
        const file = row.review as Review;
        const action = (name: string) => decideCustomer.bind(null, row.reference, row.revision, name);
        return <details key={row.reference} className="border-t border-black/20 py-3" open={reference === row.reference || undefined}>
          <summary className="cursor-pointer font-semibold">{row.reference} · {labels[file.stage]}</summary>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {(file.stage === "SUBMITTED" || file.stage === "REJECTED") &&
              <form action={action("UNDER_REVIEW")}><SubmitButton>{file.stage === "REJECTED" ? "Reopen review" : "Start review"}</SubmitButton></form>}
            {file.stage === "UNDER_REVIEW" && <>
              {certificates.map(name => file.verified.includes(name) ?
                <span key={name} className="text-sm">✓ Sample {name}</span> :
                <form key={name} action={action("verify")}>
                  <input type="hidden" name="value" value={name} />
                  <SubmitButton className="button-secondary">Verify sample {name}</SubmitButton>
                </form>)}
              <form action={action("APPROVED")}><SubmitButton disabled={file.verified.length !== certificates.length}>Approve demo</SubmitButton></form>
              <form action={action("REJECTED")}>
                <select name="value" className="field" required defaultValue="" aria-label="Rejection reason">
                  <option value="" disabled>Select reason</option>
                  <option>Sample certificate needs correction.</option>
                  <option>Sample application is incomplete.</option>
                </select>
                <SubmitButton className="button-secondary">Reject demo</SubmitButton>
              </form>
            </>}
            <p className="w-full text-sm">{file.history.at(-1)?.note}</p>
          </div>
        </details>;
      })}
    </section>
  );
}
