import "server-only";
import { randomInt, randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { requireAshaWorker } from "@/lib/asha/access";
import { prisma } from "@/lib/prisma";
import { draft, type Case } from "./workflow";

export function isDemoWorker(email: string | null) {
  return email === (process.env.FIELD_AGENT_EMAIL?.trim().toLowerCase() || "agent@example.test");
}

type Row = { file: Case; pin: string; session_token: string };

export async function hostedCase() {
  const worker = await requireAshaWorker();
  if (!isDemoWorker(worker.email)) notFound();
  const id = worker.id;
  const read = async () => (await prisma.$queryRaw<Row[]>`
    SELECT file, pin, session_token FROM hubli_demo_cases WHERE worker_id = ${id}
  `)[0];
  let row = await read();
  if (!row) {
    await prisma.$executeRaw`
      INSERT INTO hubli_demo_cases (worker_id, file, pin, session_token)
      VALUES (${id}, ${JSON.stringify(draft())}::jsonb, ${String(randomInt(10000000, 100000000))}, ${randomUUID()})
      ON CONFLICT (worker_id) DO NOTHING
    `;
    row = await read();
  }
  return {
    file: row.file, pin: row.pin, session: row.session_token,
    async save(next: Case) {
      // Compare the original snapshot so simultaneous decisions cannot overwrite each other.
      return (await prisma.$executeRaw`
        UPDATE hubli_demo_cases SET file = ${JSON.stringify(next)}::jsonb
        WHERE worker_id = ${id} AND file = ${JSON.stringify(row.file)}::jsonb
      `) === 1;
    },
  };
}
