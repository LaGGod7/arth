import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { AiCache } from "@/lib/ai/types";

/** Needs the `ai_cache_entries` migration. Same input and prompt version give the same stored answer. */
export const prismaAiCache: AiCache = {
  async get(key) {
    const row = await prisma.aiCacheEntry.findUnique({ where: { key }, select: { output: true } });
    return row?.output ?? undefined;
  },
  async set(key, task, provider, value) {
    await prisma.aiCacheEntry.upsert({
      where: { key },
      update: {},
      create: { key, task, provider, output: value as Prisma.InputJsonValue },
    });
  },
};
