"use server";

import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireApplicant } from "@/lib/auth/guards";
import { BusinessNotFoundError, requireOwnedBusiness } from "@/lib/cashflow/access";
import { parseStatementCsv } from "@/lib/cashflow/parse-csv";
import { prismaCashflowStore } from "@/lib/cashflow/prisma-store";
import { ServiceError, addCategoryRule, importStatement } from "@/lib/cashflow/service";
import { SYNTHETIC_SHOPS, generateShopStatement } from "@/lib/cashflow/synthetic";
import type { StatementRow } from "@/lib/cashflow/types";
import { MAX_BUSINESSES_PER_USER, businessSchema, consentSchema, ruleSchema, statementRowsSchema } from "@/lib/cashflow/validation";
import { getProviderAiService } from "@/lib/ai";
import { AgentError, decideAction } from "@/lib/agent/service";
import { prismaAgentStore } from "@/lib/agent/prisma-store";
import { whatsappReminderSender } from "@/lib/agent/sender";
import { prisma } from "@/lib/prisma";
import { demoLimiter, mutateLimiter, previewLimiter, saveLimiter } from "@/lib/security/limits";
import { validateStatementUpload } from "@/lib/security/upload";

export interface BusinessFormState {
  error?: string;
}

export interface PreviewState {
  error?: string;
  rows?: StatementRow[];
  parseErrors?: { line: number; reason: string }[];
  provider?: string;
  fileName?: string;
}

export interface SaveState {
  error?: string;
  inserted?: number;
  duplicates?: number;
}

const TOO_MANY = "You are doing that too fast. Please wait a few minutes and try again.";
const SAVE_FAILED = "Could not save. Please try again.";

async function ownedOrNotFound(userId: string, businessId: string) {
  try {
    return await requireOwnedBusiness(userId, businessId);
  } catch (error) {
    if (error instanceof BusinessNotFoundError) notFound();
    throw error;
  }
}

async function underBusinessLimit(userId: string): Promise<boolean> {
  return (await prisma.business.count({ where: { ownerId: userId } })) < MAX_BUSINESSES_PER_USER;
}

export async function createBusinessAction(_state: BusinessFormState, formData: FormData): Promise<BusinessFormState> {
  const user = await requireApplicant();
  if (!mutateLimiter.check(user.id).allowed) return { error: TOO_MANY };
  const parsed = businessSchema.safeParse({
    name: formData.get("name"),
    tradeType: formData.get("tradeType"),
    city: formData.get("city"),
    state: formData.get("state"),
  });
  if (!parsed.success) return { error: "Enter the shop name and what it sells. Use plain letters and numbers." };
  if (!(await underBusinessLimit(user.id))) return { error: `You can keep up to ${MAX_BUSINESSES_PER_USER} businesses. Delete one first.` };
  const business = await prisma.business.create({
    data: { ownerId: user.id, name: parsed.data.name, tradeType: parsed.data.tradeType, city: parsed.data.city ?? null, state: parsed.data.state ?? null },
    select: { id: true },
  });
  redirect(`/business/${business.id}`);
}

/** Creates a business from a made-up shop so the product can be shown without anyone's real statement. */
export async function createSampleBusinessAction(formData: FormData): Promise<void> {
  const user = await requireApplicant();
  const spec = SYNTHETIC_SHOPS.find((shop) => shop.id === formData.get("shopId"));
  if (!spec || !demoLimiter.check(user.id).allowed || !(await underBusinessLimit(user.id))) redirect("/business?notice=sample-unavailable");
  const business = await prisma.business.create({
    data: { ownerId: user.id, name: `${spec.name} (sample data)`, tradeType: spec.trade },
    select: { id: true },
  });
  await importStatement({ store: prismaCashflowStore, businessId: business.id, rows: generateShopStatement(spec).rows, source: "SYNTHETIC" });
  redirect(`/business/${business.id}`);
}

/** Reads a file and returns the rows for the owner to check. Nothing is saved yet. */
export async function previewStatementAction(_state: PreviewState, formData: FormData): Promise<PreviewState> {
  const user = await requireApplicant();
  const businessId = String(formData.get("businessId") ?? "");
  await ownedOrNotFound(user.id, businessId);
  if (!previewLimiter.check(user.id).allowed) return { error: TOO_MANY };

  const file = formData.get("statement");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a statement file first." };
  if (file.size > 7 * 1024 * 1024) return { error: "That file is too large." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validateStatementUpload({ name: file.name, mimeType: file.type, bytes });
  if (!check.ok) return { error: check.reason };

  if (check.kind === "csv") {
    const result = parseStatementCsv(new TextDecoder("utf-8").decode(bytes));
    if (!result.rows.length) return { error: result.errors[0]?.reason ?? "No transactions found in this file.", parseErrors: result.errors.slice(0, 10) };
    const valid = statementRowsSchema.safeParse(result.rows);
    if (!valid.success) return { error: "Some rows have dates or amounts outside the allowed range. Check the file.", parseErrors: result.errors.slice(0, 10) };
    return { rows: result.rows, parseErrors: result.errors.slice(0, 10), fileName: check.displayName };
  }

  // PDFs and photos go to an outside AI provider, so the owner must agree each time.
  if (formData.get("aiConsent") !== "on") return { error: "Tick the box to allow an AI service to read this file, or upload a CSV instead." };
  try {
    const { data, provider } = await getProviderAiService().extractStatement({ mimeType: check.mimeType, base64: Buffer.from(bytes).toString("base64") });
    const rows: StatementRow[] = data.rows.map((row) => ({ ...row, balance: row.balance ?? null }));
    const valid = statementRowsSchema.safeParse(rows);
    if (!valid.success) return { error: "The AI reading was not reliable enough to use. Please upload a CSV instead." };
    return { rows, provider, fileName: check.displayName };
  } catch {
    return { error: "Could not read this file automatically. Download a CSV from your bank or UPI app and upload that." };
  }
}

/** Saves rows the owner has reviewed. The rows are re-validated here; the browser is not trusted. */
export async function saveStatementAction(businessId: string, rows: StatementRow[], source: "CSV_UPLOAD" | "STATEMENT_EXTRACT"): Promise<SaveState> {
  const user = await requireApplicant();
  await ownedOrNotFound(user.id, businessId);
  if (!saveLimiter.check(user.id).allowed) return { error: TOO_MANY };
  const parsed = statementRowsSchema.safeParse(rows);
  if (!parsed.success) return { error: "Those rows could not be saved. Upload the file again." };
  if (source !== "CSV_UPLOAD" && source !== "STATEMENT_EXTRACT") return { error: SAVE_FAILED };
  try {
    const result = await importStatement({ store: prismaCashflowStore, businessId, rows: parsed.data, source });
    revalidatePath(`/business/${businessId}`);
    return { inserted: result.inserted, duplicates: result.duplicates };
  } catch (error) {
    return { error: error instanceof ServiceError ? error.message : SAVE_FAILED };
  }
}

export async function addRuleAction(formData: FormData): Promise<void> {
  const user = await requireApplicant();
  const businessId = String(formData.get("businessId") ?? "");
  await ownedOrNotFound(user.id, businessId);
  if (!mutateLimiter.check(user.id).allowed) redirect(`/business/${businessId}?notice=slow-down`);
  const parsed = ruleSchema.safeParse({ pattern: formData.get("pattern"), category: formData.get("category") });
  if (!parsed.success) redirect(`/business/${businessId}?notice=rule-invalid`);
  await addCategoryRule({ store: prismaCashflowStore, businessId, pattern: parsed.data.pattern, category: parsed.data.category });
  revalidatePath(`/business/${businessId}`);
  redirect(`/business/${businessId}?notice=rule-saved`);
}

export async function grantConsentAction(formData: FormData): Promise<void> {
  const user = await requireApplicant();
  const businessId = String(formData.get("businessId") ?? "");
  await ownedOrNotFound(user.id, businessId);
  if (!mutateLimiter.check(user.id).allowed) redirect(`/business/${businessId}?notice=slow-down`);
  const parsed = consentSchema.safeParse({ recipient: formData.get("recipient"), scopes: formData.getAll("scopes"), days: formData.get("days") });
  if (!parsed.success) redirect(`/business/${businessId}?notice=consent-invalid`);
  await prisma.consentGrant.create({
    data: {
      businessId,
      purpose: "loan-application",
      recipient: parsed.data.recipient,
      scopes: parsed.data.scopes,
      expiresAt: new Date(Date.now() + parsed.data.days * 86_400_000),
    },
  });
  revalidatePath(`/business/${businessId}`);
  redirect(`/business/${businessId}?notice=consent-saved`);
}

export async function revokeConsentAction(formData: FormData): Promise<void> {
  const user = await requireApplicant();
  const businessId = String(formData.get("businessId") ?? "");
  await ownedOrNotFound(user.id, businessId);
  if (!mutateLimiter.check(user.id).allowed) redirect(`/business/${businessId}?notice=slow-down`);
  // Scoped to the business that was just proven to be the caller's, so another business's grant id does nothing.
  await prisma.consentGrant.updateMany({
    where: { id: String(formData.get("consentId") ?? ""), businessId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  revalidatePath(`/business/${businessId}`);
  redirect(`/business/${businessId}?notice=consent-revoked`);
}

/** Deletes the business and, by cascade, every transaction, profile, rule and consent record. */
export async function deleteBusinessAction(formData: FormData): Promise<void> {
  const user = await requireApplicant();
  const businessId = String(formData.get("businessId") ?? "");
  const business = await ownedOrNotFound(user.id, businessId);
  if (String(formData.get("confirmName") ?? "").trim() !== business.name) redirect(`/business/${businessId}?notice=delete-mismatch`);
  await prisma.business.deleteMany({ where: { id: businessId, ownerId: user.id } });
  revalidatePath("/business");
  redirect("/business?notice=deleted");
}

/** The owner approves or rejects one suggested reminder. Ownership is proven first; the id alone grants nothing. */
export async function decideAgentActionAction(formData: FormData): Promise<void> {
  const user = await requireApplicant();
  const businessId = String(formData.get("businessId") ?? "");
  await ownedOrNotFound(user.id, businessId);
  if (!mutateLimiter.check(user.id).allowed) redirect(`/business/${businessId}?notice=slow-down`);
  const decision = formData.get("decision") === "approve" ? "approve" : "reject";
  const owner = await prisma.user.findUnique({ where: { id: user.id }, select: { phone: true } });
  let notice = "reminder-failed";
  try {
    const result = await decideAction({
      store: prismaAgentStore,
      businessId,
      actionId: String(formData.get("actionId") ?? ""),
      decision,
      ownerPhone: owner?.phone ?? null,
      sender: whatsappReminderSender,
    });
    notice = result === "sent" ? "reminder-sent" : result === "rejected" ? "reminder-rejected" : result === "already-decided" ? "reminder-done" : "reminder-failed";
  } catch (error) {
    if (!(error instanceof AgentError)) throw error;
  }
  revalidatePath(`/business/${businessId}`);
  redirect(`/business/${businessId}?notice=${notice}`);
}
