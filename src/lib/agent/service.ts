import { proposeActions, type BusinessSnapshot, type PastAction } from "./plan";
import { renderMessage, type AgentActionKind, type ReminderLanguage } from "./templates";

export interface StoredAction extends PastAction {
  id: string;
  businessId: string;
  reason: string;
  language: ReminderLanguage;
  message: string;
  channel: string | null;
  attempts: number;
  sentAt: Date | null;
  lastError: string | null;
}

export interface AgentStore {
  history(businessId: string): Promise<StoredAction[]>;
  create(input: { businessId: string; kind: AgentActionKind; reason: string; language: ReminderLanguage; message: string }): Promise<StoredAction>;
  /** Moves a row from PROPOSED to REJECTED. Returns false if it was no longer PROPOSED. */
  reject(id: string, businessId: string): Promise<boolean>;
  /** Atomically takes the right to send: PROPOSED to SENT. Only one caller can win, so a double click sends once. */
  claim(id: string, businessId: string): Promise<boolean>;
  /** Records the outcome of a claimed send. */
  settle(id: string, businessId: string, outcome: { ok: true; channel: string } | { ok: false; error: string }): Promise<void>;
}

export interface ReminderSender {
  /** Returns the channel used, or throws a short reason. */
  send(toPhone: string, body: string): Promise<{ channel: string }>;
}

export class AgentError extends Error {}

/** Only short codes such as "whatsapp-rejected" are stored. Anything else (which could carry a token or URL) becomes "send-failed". */
function safeReason(error: unknown): string {
  return error instanceof Error && /^[a-z][a-z-]{0,39}$/.test(error.message) ? error.message : "send-failed";
}

/** Digits only; 10 to 15 long; Indian 10-digit numbers get the 91 prefix. Null if it cannot be a phone number. */
export function normalizePhone(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

/** Creates a proposal for every rule that fires. Safe to call on every page load. */
export async function refreshProposals(args: {
  store: AgentStore;
  businessId: string;
  shopName: string;
  language: ReminderLanguage;
  snapshot: Omit<BusinessSnapshot, "history">;
}): Promise<number> {
  const history = await args.store.history(args.businessId);
  const proposals = proposeActions({ ...args.snapshot, history });
  for (const p of proposals) {
    await args.store.create({
      businessId: args.businessId,
      kind: p.kind,
      reason: p.reason,
      language: args.language,
      message: renderMessage(p.kind, args.language, { shop: args.shopName, date: p.date, months: p.months, recipient: p.recipient }),
    });
  }
  return proposals.length;
}

export type Decision = "approve" | "reject";

/**
 * The owner's decision. Approving sends the stored message to the owner's own phone, once.
 * A second click, or a different tab, finds the row already decided and does nothing.
 */
export async function decideAction(args: {
  store: AgentStore;
  businessId: string;
  actionId: string;
  decision: Decision;
  ownerPhone: string | null;
  sender: ReminderSender;
}): Promise<"sent" | "failed" | "rejected" | "already-decided"> {
  const history = await args.store.history(args.businessId);
  const action = history.find((a) => a.id === args.actionId);
  if (!action) throw new AgentError("Action not found");
  if (action.status !== "PROPOSED") return "already-decided";

  if (args.decision === "reject") {
    return (await args.store.reject(action.id, args.businessId)) ? "rejected" : "already-decided";
  }

  const phone = normalizePhone(args.ownerPhone);
  if (!(await args.store.claim(action.id, args.businessId))) return "already-decided";
  if (!phone) {
    await args.store.settle(action.id, args.businessId, { ok: false, error: "no-phone" });
    return "failed";
  }
  try {
    const { channel } = await args.sender.send(phone, action.message);
    await args.store.settle(action.id, args.businessId, { ok: true, channel });
    return "sent";
  } catch (error) {
    await args.store.settle(action.id, args.businessId, { ok: false, error: safeReason(error) });
    return "failed";
  }
}
