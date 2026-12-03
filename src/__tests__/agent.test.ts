import { describe, expect, it, vi } from "vitest";

import { MAX_REMINDERS_PER_KIND, explainChecks, monthsBetween, proposeActions, type BusinessSnapshot, type PastAction } from "@/lib/agent/plan";
import { AgentError, decideAction, normalizePhone, refreshProposals, type AgentStore, type ReminderSender, type StoredAction } from "@/lib/agent/service";
import { translate } from "@/lib/i18n";
import { clean, renderMessage } from "@/lib/agent/templates";

const DAY = 86_400_000;
const now = new Date("2026-12-04T00:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * DAY);

const base = (over: Partial<BusinessSnapshot> = {}): BusinessSnapshot => ({
  now,
  latestTransaction: ago(5),
  monthsCovered: 6,
  nextConsentExpiry: null,
  recipient: null,
  history: [],
  ...over,
});
const past = (over: Partial<PastAction>): PastAction => ({ kind: "STATEMENT_STALE", status: "SENT", proposedAt: ago(30), decidedAt: ago(30), ...over });

describe("proposal rules", () => {
  it("proposes nothing for a fresh, complete business", () => {
    expect(proposeActions(base())).toEqual([]);
  });
  it("flags a statement older than 35 days, with the real date", () => {
    const [p] = proposeActions(base({ latestTransaction: ago(40) }));
    expect(p.kind).toBe("STATEMENT_STALE");
    expect(p.reason).toContain("40 days");
  });
  it("flags fewer than six months", () => {
    const out = proposeActions(base({ monthsCovered: 3 }));
    expect(out.map((p) => p.kind)).toEqual(["STATEMENT_SHORT"]);
  });
  it("flags a permission ending within a week, but not one far away or already ended", () => {
    const soon = proposeActions(base({ nextConsentExpiry: new Date(now.getTime() + 3 * DAY), recipient: "Sample Bank" }));
    expect(soon.map((p) => p.kind)).toEqual(["CONSENT_EXPIRING"]);
    expect(proposeActions(base({ nextConsentExpiry: new Date(now.getTime() + 20 * DAY), recipient: "Sample Bank" }))).toEqual([]);
    expect(proposeActions(base({ nextConsentExpiry: new Date(now.getTime() - DAY), recipient: "Sample Bank" }))).toEqual([]);
  });
  it("does not propose a kind that is already waiting", () => {
    expect(proposeActions(base({ latestTransaction: ago(40), history: [past({ status: "PROPOSED", proposedAt: ago(1) })] }))).toEqual([]);
  });
  it("waits a week between reminders and stops after the cap", () => {
    expect(proposeActions(base({ latestTransaction: ago(40), history: [past({ proposedAt: ago(2) })] }))).toEqual([]);
    expect(proposeActions(base({ latestTransaction: ago(40), history: [past({ proposedAt: ago(9) })] }))).toHaveLength(1);
    const many = Array.from({ length: MAX_REMINDERS_PER_KIND }, (_, i) => past({ proposedAt: ago(20 + i * 10) }));
    expect(proposeActions(base({ latestTransaction: ago(40), history: many }))).toEqual([]);
  });
  it("respects a recent rejection", () => {
    const rejected = past({ status: "REJECTED", proposedAt: ago(3), decidedAt: ago(3) });
    expect(proposeActions(base({ latestTransaction: ago(40), history: [rejected] }))).toEqual([]);
    expect(proposeActions(base({ latestTransaction: ago(40), history: [{ ...rejected, decidedAt: ago(20), proposedAt: ago(20) }] }))).toHaveLength(1);
  });
  it("counts months inclusively", () => {
    expect(monthsBetween(new Date("2026-06-01T00:00:00Z"), new Date("2026-11-30T00:00:00Z"))).toBe(6);
  });
});

describe("templates", () => {
  it("renders every kind in every language with the values filled in", () => {
    for (const lang of ["en", "hi", "kn"] as const) {
      expect(renderMessage("STATEMENT_STALE", lang, { shop: "Lakshmi Kirana", date: "2026-10-01" })).toContain("2026-10-01");
      expect(renderMessage("STATEMENT_SHORT", lang, { shop: "Lakshmi Kirana", months: 3 })).toContain("3");
      expect(renderMessage("CONSENT_EXPIRING", lang, { shop: "Lakshmi Kirana", date: "2026-12-08", recipient: "Sample Bank" })).toContain("Sample Bank");
    }
  });
  it("strips markup, links and control characters from names", () => {
    const text = renderMessage("CONSENT_EXPIRING", "en", { shop: "<b>Shop</b>\n\u0000https://evil.example", date: "2026-12-08", recipient: "Bank\r\n{{x}}" });
    expect(text).not.toMatch(/[<>{}\u0000\r]/);
    expect(text).not.toContain("https://");
    expect(text).not.toContain("\n");
  });
  it("rejects a malformed date instead of printing it", () => {
    expect(renderMessage("STATEMENT_STALE", "en", { shop: "A", date: "tomorrow; drop table" })).not.toContain("drop table");
  });
  it("caps length and keeps Indian-language names", () => {
    expect(clean("x".repeat(500)).length).toBe(60);
    expect(clean("ಲಕ್ಷ್ಮಿ ಅಂಗಡಿ")).toBe("ಲಕ್ಷ್ಮಿ ಅಂಗಡಿ");
  });
});

describe("phone numbers", () => {
  it("accepts 10-digit Indian numbers and international digits only", () => {
    expect(normalizePhone("98765 43210")).toBe("919876543210");
    expect(normalizePhone("+91 98765-43210")).toBe("919876543210");
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });
});

function memoryStore() {
  const rows: StoredAction[] = [];
  let n = 0;
  const store: AgentStore = {
    async history(businessId) { return rows.filter((r) => r.businessId === businessId); },
    async create(input) {
      const row: StoredAction = { ...input, id: `a${++n}`, status: "PROPOSED", channel: null, attempts: 0, proposedAt: now, decidedAt: null, sentAt: null, lastError: null };
      rows.push(row);
      return row;
    },
    async reject(id, businessId) {
      const r = rows.find((x) => x.id === id && x.businessId === businessId && x.status === "PROPOSED");
      if (!r) return false;
      r.status = "REJECTED";
      return true;
    },
    async claim(id, businessId) {
      const r = rows.find((x) => x.id === id && x.businessId === businessId && x.status === "PROPOSED");
      if (!r) return false;
      r.status = "SENT";
      r.attempts += 1;
      return true;
    },
    async settle(id, businessId, outcome) {
      const r = rows.find((x) => x.id === id && x.businessId === businessId)!;
      if (outcome.ok) { r.status = "SENT"; r.channel = outcome.channel; } else { r.status = "FAILED"; r.lastError = outcome.error; }
    },
  };
  return { store, rows };
}

const okSender = (): ReminderSender & { send: ReturnType<typeof vi.fn> } => ({ send: vi.fn(async () => ({ channel: "simulated" })) });

describe("approval flow", () => {
  async function withProposal() {
    const mem = memoryStore();
    await refreshProposals({ store: mem.store, businessId: "b1", shopName: "Lakshmi Kirana", language: "en", snapshot: { now, latestTransaction: ago(40), monthsCovered: 6, nextConsentExpiry: null, recipient: null } });
    return mem;
  }

  it("creates a proposal once, even if the page loads twice", async () => {
    const mem = await withProposal();
    await refreshProposals({ store: mem.store, businessId: "b1", shopName: "Lakshmi Kirana", language: "en", snapshot: { now, latestTransaction: ago(40), monthsCovered: 6, nextConsentExpiry: null, recipient: null } });
    expect(mem.rows).toHaveLength(1);
    expect(mem.rows[0].status).toBe("PROPOSED");
  });

  it("sends nothing until approved", async () => {
    const sender = okSender();
    await withProposal();
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("approve sends the stored message to the owner's own number, once", async () => {
    const mem = await withProposal();
    const sender = okSender();
    const args = { store: mem.store, businessId: "b1", actionId: "a1", decision: "approve" as const, ownerPhone: "9876543210", sender };
    expect(await decideAction(args)).toBe("sent");
    expect(sender.send).toHaveBeenCalledWith("919876543210", mem.rows[0].message);
    expect(await decideAction(args)).toBe("already-decided");
    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it("two simultaneous approvals send once", async () => {
    const mem = await withProposal();
    const sender = okSender();
    const args = { store: mem.store, businessId: "b1", actionId: "a1", decision: "approve" as const, ownerPhone: "9876543210", sender };
    const results = await Promise.all([decideAction(args), decideAction(args)]);
    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(results.filter((r) => r === "sent")).toHaveLength(1);
  });

  it("reject sends nothing and cannot be approved afterwards", async () => {
    const mem = await withProposal();
    const sender = okSender();
    const base = { store: mem.store, businessId: "b1", actionId: "a1", ownerPhone: "9876543210", sender };
    expect(await decideAction({ ...base, decision: "reject" })).toBe("rejected");
    expect(await decideAction({ ...base, decision: "approve" })).toBe("already-decided");
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("a missing phone number fails safely without sending", async () => {
    const mem = await withProposal();
    const sender = okSender();
    expect(await decideAction({ store: mem.store, businessId: "b1", actionId: "a1", decision: "approve", ownerPhone: null, sender })).toBe("failed");
    expect(mem.rows[0].lastError).toBe("no-phone");
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("a sender error is recorded briefly and not leaked", async () => {
    const mem = await withProposal();
    const sender: ReminderSender = { send: async () => { throw new Error("token=SECRET-123 rejected by upstream"); } };
    expect(await decideAction({ store: mem.store, businessId: "b1", actionId: "a1", decision: "approve", ownerPhone: "9876543210", sender })).toBe("failed");
    expect(mem.rows[0].status).toBe("FAILED");
    expect(mem.rows[0].lastError).toBe("send-failed");
  });

  it("another business's action id is not found", async () => {
    const mem = await withProposal();
    await expect(decideAction({ store: mem.store, businessId: "someone-else", actionId: "a1", decision: "approve", ownerPhone: "9876543210", sender: okSender() })).rejects.toBeInstanceOf(AgentError);
  });
});


describe("agent step trace", () => {
  const base = { now: new Date("2026-12-04T00:00:00Z"), latestTransaction: new Date("2026-11-30T00:00:00Z"), monthsCovered: 6, nextConsentExpiry: null, recipient: null, history: [] };
  it("lists every rule with what it saw and agrees with the proposals", () => {
    const steps = explainChecks({ ...base, latestTransaction: new Date("2026-09-01T00:00:00Z"), monthsCovered: 2 });
    expect(steps.map((s) => s.rule)).toEqual(["STATEMENT_STALE", "STATEMENT_SHORT", "CONSENT_EXPIRING"]);
    expect(steps[0].outcome).toBe("suggested");
    expect(steps[1].outcome).toBe("suggested");
    expect(steps[2]).toMatchObject({ outcome: "not-needed", found: "No active permission." });
  });
  it("says why a needed reminder was held back", () => {
    const steps = explainChecks({ ...base, latestTransaction: new Date("2026-09-01T00:00:00Z"), history: [{ kind: "STATEMENT_STALE", status: "PROPOSED", proposedAt: new Date("2026-12-03T00:00:00Z"), decidedAt: null }] });
    expect(steps[0]).toMatchObject({ outcome: "held-back", heldBack: "already waiting for the owner" });
  });
  it("translates every trace sentence to Kannada and Hindi", () => {
    const steps = explainChecks({ ...base, latestTransaction: new Date("2026-09-01T00:00:00Z"), monthsCovered: 2, nextConsentExpiry: new Date("2026-12-08T00:00:00Z"), recipient: "Bank" });
    for (const s of steps) for (const text of [s.looks, s.found]) for (const l of ["kn", "hi"] as const) expect(translate(l, text)).not.toBe(text);
  });
});
