import { getCurrentUser } from "@/lib/auth/guards";
import { BusinessNotFoundError, getActiveConsent, requireOwnedBusiness } from "@/lib/cashflow/access";
import { buildLenderFile, canonicalJson } from "@/lib/cashflow/lender-file";
import { createLenderPdf } from "@/lib/cashflow/lender-pdf";
import { computeProfile } from "@/lib/cashflow/profile";
import { prismaCashflowStore } from "@/lib/cashflow/prisma-store";
import { buildLoanReport } from "@/lib/cashflow/service";
import { loanQuerySchema } from "@/lib/cashflow/validation";
import { prisma } from "@/lib/prisma";
import { exportLimiter } from "@/lib/security/limits";

const noStore = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "business";
}

/**
 * Produces the lender file for one live permission. The owner downloads it and hands it over; each download
 * is written to the permission's access log with the file's integrity hash.
 */
export async function GET(request: Request, context: { params: Promise<{ businessId: string }> }) {
  const user = await getCurrentUser();
  if (!user?.isActive) return new Response("Unauthorized", { status: 401, headers: noStore });
  if (!exportLimiter.check(user.id).allowed) return new Response("Too many requests", { status: 429, headers: noStore });

  const { businessId } = await context.params;
  let business;
  try {
    business = await requireOwnedBusiness(user.id, businessId);
  } catch (error) {
    if (error instanceof BusinessNotFoundError) return new Response("Not found", { status: 404, headers: noStore });
    throw error;
  }

  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "json" ? "json" : "pdf";
  const consent = await getActiveConsent({ businessId, consentId: url.searchParams.get("consentId") ?? "" });
  if (!consent) return new Response("Permission is missing, expired or withdrawn", { status: 403, headers: noStore });

  const loan = loanQuerySchema.safeParse({
    amount: url.searchParams.get("amount") ?? 200000,
    rate: url.searchParams.get("rate") ?? 11,
    months: url.searchParams.get("months") ?? 36,
  });
  if (!loan.success) return new Response("Invalid loan details", { status: 400, headers: noStore });

  const rows = await prismaCashflowStore.listTransactions(businessId);
  const metrics = computeProfile(rows);
  if (!metrics) return new Response("Add a statement first", { status: 409, headers: noStore });

  const loanRequest = { amount: loan.data.amount, annualRatePercent: loan.data.rate, months: loan.data.months };
  const file = buildLenderFile({
    now: new Date(),
    business: { name: business.name, tradeType: business.tradeType, city: business.city, state: business.state },
    consent,
    metrics,
    rows,
    loan: loanRequest,
    report: buildLoanReport(metrics, loanRequest),
  });

  await prisma.consentAccessLog.create({
    data: { consentId: consent.id, businessId, action: format === "pdf" ? "EXPORT_PDF" : "EXPORT_JSON", fileHash: file.integrity.hash },
  });

  const name = `arth-${slug(business.name)}-${file.generatedAt.slice(0, 10)}`;
  if (format === "json") {
    return new Response(canonicalJson(file), {
      headers: { ...noStore, "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.json"` },
    });
  }
  const pdf = await createLenderPdf(file);
  return new Response(Buffer.from(pdf), {
    headers: { ...noStore, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}.pdf"` },
  });
}
