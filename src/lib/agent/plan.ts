import type { AgentActionKind } from "./templates";

export const STALE_AFTER_DAYS = 35;
export const TARGET_MONTHS = 6;
export const CONSENT_WARNING_DAYS = 7;
export const MAX_REMINDERS_PER_KIND = 3;
export const MIN_DAYS_BETWEEN_REMINDERS = 7;
export const DAYS_AFTER_REJECTION = 14;

const DAY = 86_400_000;

export interface PastAction {
  kind: AgentActionKind;
  status: "PROPOSED" | "SENT" | "FAILED" | "REJECTED";
  proposedAt: Date;
  decidedAt: Date | null;
}

export interface BusinessSnapshot {
  now: Date;
  /** Date of the newest transaction, or null when nothing is imported. */
  latestTransaction: Date | null;
  /** Calendar months between the oldest and newest transaction, inclusive. */
  monthsCovered: number;
  /** Earliest expiry among active (not expired, not revoked) permissions, or null. */
  nextConsentExpiry: Date | null;
  recipient: string | null;
  history: PastAction[];
}

export interface Proposal {
  kind: AgentActionKind;
  reason: string;
  date?: string;
  months?: number;
  recipient?: string;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Why a kind may not be proposed right now, or null if it may. Pure and testable. */
function blocked(kind: AgentActionKind, snap: BusinessSnapshot): string | null {
  const past = snap.history.filter((h) => h.kind === kind);
  if (past.some((h) => h.status === "PROPOSED")) return "already waiting for the owner";
  if (past.filter((h) => h.status === "SENT").length >= MAX_REMINDERS_PER_KIND) return "enough reminders already sent";
  const lastSent = past.filter((h) => h.status === "SENT").sort((a, b) => b.proposedAt.getTime() - a.proposedAt.getTime())[0];
  if (lastSent && snap.now.getTime() - lastSent.proposedAt.getTime() < MIN_DAYS_BETWEEN_REMINDERS * DAY) return "reminded too recently";
  const lastRejected = past.filter((h) => h.status === "REJECTED").sort((a, b) => (b.decidedAt?.getTime() ?? 0) - (a.decidedAt?.getTime() ?? 0))[0];
  if (lastRejected && snap.now.getTime() - (lastRejected.decidedAt ?? lastRejected.proposedAt).getTime() < DAYS_AFTER_REJECTION * DAY) return "owner said no recently";
  return null;
}

/** Rules decide what to suggest. The result is only ever a suggestion for the owner to approve or reject. */
export function proposeActions(snap: BusinessSnapshot): Proposal[] {
  const out: Proposal[] = [];
  if (snap.latestTransaction) {
    const ageDays = Math.floor((snap.now.getTime() - snap.latestTransaction.getTime()) / DAY);
    if (ageDays > STALE_AFTER_DAYS && !blocked("STATEMENT_STALE", snap)) {
      out.push({ kind: "STATEMENT_STALE", reason: `The newest transaction is ${ageDays} days old (${iso(snap.latestTransaction)}).`, date: iso(snap.latestTransaction) });
    }
    if (snap.monthsCovered > 0 && snap.monthsCovered < TARGET_MONTHS && !blocked("STATEMENT_SHORT", snap)) {
      out.push({ kind: "STATEMENT_SHORT", reason: `Only ${snap.monthsCovered} of ${TARGET_MONTHS} months of statements are loaded.`, months: snap.monthsCovered });
    }
  }
  if (snap.nextConsentExpiry && snap.recipient) {
    const left = (snap.nextConsentExpiry.getTime() - snap.now.getTime()) / DAY;
    if (left > 0 && left <= CONSENT_WARNING_DAYS && !blocked("CONSENT_EXPIRING", snap)) {
      out.push({ kind: "CONSENT_EXPIRING", reason: `Permission for ${snap.recipient} ends on ${iso(snap.nextConsentExpiry)}.`, date: iso(snap.nextConsentExpiry), recipient: snap.recipient });
    }
  }
  return out;
}

/** Whole calendar months spanned, inclusive: Jun 1 to Nov 30 is 6. */
export function monthsBetween(from: Date, to: Date): number {
  return (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth()) + 1;
}

export type CheckOutcome = "suggested" | "not-needed" | "held-back";

export interface CheckStep {
  rule: AgentActionKind;
  /** What the rule looks at, in plain words. */
  looks: string;
  /** What it found. Only numbers and dates already in the snapshot. */
  found: string;
  outcome: CheckOutcome;
  /** Why a needed reminder was held back (for example, the owner said no recently). */
  heldBack?: string;
}

/**
 * The agent's visible step trace: every rule, what it saw, and what it decided.
 * Built from the same inputs and the same `blocked` check as `proposeActions`, so it cannot disagree with it.
 */
export function explainChecks(snap: BusinessSnapshot): CheckStep[] {
  const suggested = new Set(proposeActions(snap).map((p) => p.kind));
  const step = (rule: AgentActionKind, looks: string, found: string, needed: boolean): CheckStep => {
    if (suggested.has(rule)) return { rule, looks, found, outcome: "suggested" };
    if (needed) return { rule, looks, found, outcome: "held-back", heldBack: blocked(rule, snap) ?? undefined };
    return { rule, looks, found, outcome: "not-needed" };
  };
  const age = snap.latestTransaction ? Math.floor((snap.now.getTime() - snap.latestTransaction.getTime()) / DAY) : null;
  const left = snap.nextConsentExpiry ? (snap.nextConsentExpiry.getTime() - snap.now.getTime()) / DAY : null;
  return [
    step("STATEMENT_STALE", `Is the newest transaction more than ${STALE_AFTER_DAYS} days old?`, age === null ? "No transactions loaded." : `Newest transaction is ${age} days old.`, age !== null && age > STALE_AFTER_DAYS),
    step("STATEMENT_SHORT", `Are there fewer than ${TARGET_MONTHS} months of statements?`, snap.monthsCovered ? `${snap.monthsCovered} months loaded.` : "No months loaded.", snap.monthsCovered > 0 && snap.monthsCovered < TARGET_MONTHS),
    step("CONSENT_EXPIRING", `Does a lender permission end within ${CONSENT_WARNING_DAYS} days?`, left === null ? "No active permission." : `Next permission ends in ${Math.max(0, Math.ceil(left))} days.`, left !== null && left > 0 && left <= CONSENT_WARNING_DAYS && Boolean(snap.recipient)),
  ];
}
