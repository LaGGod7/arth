import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { runRetention, type RetentionDb } from "@/lib/retention";

const db: RetentionDb = {
  agentAction: { deleteMany: ({ where }) => prisma.agentAction.deleteMany({ where: where as never }) },
  consentGrant: { deleteMany: ({ where }) => prisma.consentGrant.deleteMany({ where: where as never }) },
  consentAccessLog: { deleteMany: ({ where }) => prisma.consentAccessLog.deleteMany({ where: where as never }) },
  aiCacheEntry: { deleteMany: ({ where }) => prisma.aiCacheEntry.deleteMany({ where: where as never }) },
};

export const dynamic = "force-dynamic";

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false; // fail closed when not configured
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Called daily by the host's scheduler with `Authorization: Bearer $CRON_SECRET`. Returns counts only. */
export async function GET(request: Request) {
  if (!authorised(request)) return new NextResponse("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    const result = await runRetention(db);
    return NextResponse.json({ ok: true, deleted: result }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
