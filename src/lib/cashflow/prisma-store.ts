import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { CashflowStore } from "@/lib/cashflow/service";
import { prisma } from "@/lib/prisma";

const CHUNK = 1000;

function toDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

export const prismaCashflowStore: CashflowStore = {
  countTransactions: (businessId) => prisma.transaction.count({ where: { businessId } }),

  async insertTransactions(businessId, rows) {
    let inserted = 0;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const result = await prisma.transaction.createMany({
        skipDuplicates: true,
        data: rows.slice(i, i + CHUNK).map((row) => ({
          businessId,
          occurredOn: toDate(row.date),
          description: row.description,
          amount: row.amount,
          direction: row.direction === "in" ? ("IN" as const) : ("OUT" as const),
          balance: row.balance,
          counterparty: row.counterparty,
          category: row.category,
          source: row.source,
          fingerprint: row.fingerprint,
        })),
      });
      inserted += result.count;
    }
    return inserted;
  },

  async listTransactions(businessId) {
    const rows = await prisma.transaction.findMany({
      where: { businessId },
      orderBy: [{ occurredOn: "asc" }, { createdAt: "asc" }],
      select: { occurredOn: true, description: true, amount: true, direction: true, balance: true, counterparty: true, category: true },
    });
    return rows.map((row) => ({
      date: row.occurredOn.toISOString().slice(0, 10),
      description: row.description,
      amount: Number(row.amount),
      direction: row.direction === "IN" ? ("in" as const) : ("out" as const),
      balance: row.balance === null ? null : Number(row.balance),
      counterparty: row.counterparty,
      category: row.category,
    }));
  },

  async listRules(businessId) {
    const rules = await prisma.categoryRule.findMany({ where: { businessId }, select: { pattern: true, category: true } });
    return rules;
  },

  async saveRule(businessId, rule) {
    await prisma.categoryRule.upsert({
      where: { businessId_pattern: { businessId, pattern: rule.pattern } },
      update: { category: rule.category },
      create: { businessId, pattern: rule.pattern, category: rule.category },
    });
  },

  async recategorize(businessId, pattern, category) {
    const result = await prisma.transaction.updateMany({
      where: { businessId, categoryConfirmed: false, description: { contains: pattern, mode: "insensitive" } },
      data: { category, categoryConfirmed: true },
    });
    return result.count;
  },

  async saveProfile(businessId, metrics) {
    await prisma.cashflowProfile.create({
      data: {
        businessId,
        windowStart: toDate(metrics.windowStart),
        windowEnd: toDate(metrics.windowEnd),
        version: metrics.version,
        metrics: metrics as unknown as Prisma.InputJsonValue,
      },
    });
  },
};
