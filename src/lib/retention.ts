const DAY = 86_400_000;

/** How long each kind of record is kept. Statement data belongs to the owner, who can delete it at any time; it is not purged here. */
export const RETENTION_DAYS = {
  agentActionDone: 180,
  agentActionUnanswered: 60,
  consentAfterEnd: 365,
  accessLog: 365,
  aiCache: 30,
} as const;

export interface RetentionDb {
  agentAction: { deleteMany(args: { where: unknown }): Promise<{ count: number }> };
  consentGrant: { deleteMany(args: { where: unknown }): Promise<{ count: number }> };
  consentAccessLog: { deleteMany(args: { where: unknown }): Promise<{ count: number }> };
  aiCacheEntry: { deleteMany(args: { where: unknown }): Promise<{ count: number }> };
}

export interface RetentionResult {
  agentActions: number;
  consents: number;
  accessLogs: number;
  aiCache: number;
}

/** Deletes records past their retention period. Returns counts only; never logs or returns any content. */
export async function runRetention(db: RetentionDb, now: Date = new Date()): Promise<RetentionResult> {
  const before = (days: number) => new Date(now.getTime() - days * DAY);
  const agentDone = await db.agentAction.deleteMany({ where: { status: { not: "PROPOSED" }, proposedAt: { lt: before(RETENTION_DAYS.agentActionDone) } } });
  const agentOpen = await db.agentAction.deleteMany({ where: { status: "PROPOSED", proposedAt: { lt: before(RETENTION_DAYS.agentActionUnanswered) } } });
  const logs = await db.consentAccessLog.deleteMany({ where: { createdAt: { lt: before(RETENTION_DAYS.accessLog) } } });
  const cutoff = before(RETENTION_DAYS.consentAfterEnd);
  const consents = await db.consentGrant.deleteMany({ where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] } });
  const cache = await db.aiCacheEntry.deleteMany({ where: { createdAt: { lt: before(RETENTION_DAYS.aiCache) } } });
  return { agentActions: agentDone.count + agentOpen.count, consents: consents.count, accessLogs: logs.count, aiCache: cache.count };
}
