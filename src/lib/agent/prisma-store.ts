import "server-only";

import { prisma } from "@/lib/prisma";
import type { AgentStore, StoredAction } from "./service";
import type { ReminderLanguage } from "./templates";

type Row = Awaited<ReturnType<typeof prisma.agentAction.findMany>>[number];

const toStored = (r: Row): StoredAction => ({
  id: r.id,
  businessId: r.businessId,
  kind: r.kind,
  reason: r.reason,
  language: (["en", "hi", "kn"].includes(r.language) ? r.language : "en") as ReminderLanguage,
  message: r.message,
  status: r.status,
  channel: r.channel,
  attempts: r.attempts,
  proposedAt: r.proposedAt,
  decidedAt: r.decidedAt,
  sentAt: r.sentAt,
  lastError: r.lastError,
});

export const prismaAgentStore: AgentStore = {
  async history(businessId) {
    return (await prisma.agentAction.findMany({ where: { businessId }, orderBy: { proposedAt: "desc" }, take: 50 })).map(toStored);
  },
  async create(input) {
    return toStored(await prisma.agentAction.create({ data: input }));
  },
  async reject(id, businessId) {
    const r = await prisma.agentAction.updateMany({ where: { id, businessId, status: "PROPOSED" }, data: { status: "REJECTED", decidedAt: new Date() } });
    return r.count === 1;
  },
  async claim(id, businessId) {
    const now = new Date();
    const r = await prisma.agentAction.updateMany({ where: { id, businessId, status: "PROPOSED" }, data: { status: "SENT", decidedAt: now, attempts: { increment: 1 } } });
    return r.count === 1;
  },
  async settle(id, businessId, outcome) {
    await prisma.agentAction.updateMany({
      where: { id, businessId },
      data: outcome.ok ? { status: "SENT", channel: outcome.channel, sentAt: new Date(), lastError: null } : { status: "FAILED", lastError: outcome.error },
    });
  },
};
