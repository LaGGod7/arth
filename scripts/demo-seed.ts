/**
 * Creates a demo applicant with the three made-up shops, ready for the video.
 * Everything is synthetic. Run: DEMO_EMAIL=... DEMO_PASSWORD=... [DEMO_PHONE=...] npm run demo:seed
 * Safe to re-run: the account is updated and shops that already exist are left alone.
 */
import "dotenv/config";

import { hash } from "bcryptjs";

import { prismaCashflowStore } from "../src/lib/cashflow/prisma-store";
import { importStatement } from "../src/lib/cashflow/service";
import { SYNTHETIC_SHOPS, generateShopStatement } from "../src/lib/cashflow/synthetic";
import { prisma } from "../src/lib/prisma";

async function main() {
  const email = process.env.DEMO_EMAIL?.trim().toLowerCase();
  const password = process.env.DEMO_PASSWORD;
  const phone = process.env.DEMO_PHONE?.trim() || null;
  if (!email || !password) throw new Error("Set DEMO_EMAIL and DEMO_PASSWORD (12+ characters).");
  if (password.length < 12) throw new Error("DEMO_PASSWORD must have at least 12 characters.");
  if (process.env.NODE_ENV === "production" && process.env.DEMO_SEED_ALLOW !== "true") {
    throw new Error("Refusing to create a demo account in production. Set DEMO_SEED_ALLOW=true if you really mean it.");
  }

  const passwordHash = await hash(password, 12);
  const user = await prisma.user.upsert({
    where: { email },
    update: { passwordHash, phone, isActive: true },
    create: { email, name: "Demo Owner", passwordHash, phone, role: "APPLICANT" },
  });

  for (const spec of SYNTHETIC_SHOPS) {
    const name = `${spec.name} (sample data)`;
    const existing = await prisma.business.findFirst({ where: { ownerId: user.id, name }, select: { id: true } });
    if (existing) { console.log(`kept   ${name}`); continue; }
    const business = await prisma.business.create({ data: { ownerId: user.id, name, tradeType: spec.trade } });
    const result = await importStatement({ store: prismaCashflowStore, businessId: business.id, rows: generateShopStatement(spec).rows, source: "SYNTHETIC" });
    console.log(`added  ${name}: ${result.inserted} transactions`);
  }
  console.log(`\nDemo account ready: ${email}${phone ? " (phone set for WhatsApp reminders)" : " (no phone: reminders cannot be sent)"}`);
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : "Seed failed"); process.exitCode = 1; }).finally(() => prisma.$disconnect());
