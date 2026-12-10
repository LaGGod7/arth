/**
 * Creates a demo applicant with the three made-up shops, ready for the video.
 * Everything is synthetic. Run: DEMO_EMAIL=... DEMO_PASSWORD=... [DEMO_PHONE=...] npm run demo:seed
 * Safe to re-run: the account is updated and shops that already exist are left alone.
 *
 * Optional field-agent account (the /asha-worker dashboard): also set FIELD_AGENT_EMAIL and
 * FIELD_AGENT_PASSWORD (12+ characters). It creates that user plus five made-up villagers in
 * different stages (draft, follow-up due, submitted, under review with a rejected document).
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
  await seedFieldAgent();
  console.log(`\nDemo account ready: ${email}${phone ? " (phone set for WhatsApp reminders)" : " (no phone: reminders cannot be sent)"}`);
}

const VILLAGERS = [
  { name: "Savitri Bai", village: "Kusugal", phone: "9000000001", status: "DRAFT", category: "micro-enterprise", trade: "Tailoring", amount: 80000, followDays: -2 },
  { name: "Ramappa Naik", village: "Unkal", phone: null, status: "DRAFT", category: "trading", trade: "Vegetable cart", amount: 50000, followDays: null },
  { name: "Fatima Begum", village: "Gokul", phone: "9000000003", status: "SUBMITTED", category: "micro-enterprise", trade: "Snacks stall", amount: 120000, followDays: 5 },
  { name: "Basavaraj Hiremath", village: "Kusugal", phone: "9000000004", status: "UNDER_REVIEW", category: "services", trade: "Mobile repair", amount: 150000, followDays: null, rejectedDoc: true },
  { name: "Lakshmavva", village: "Shirur", phone: "9000000005", status: "SUBMITTED", category: "agriculture-allied", trade: "Dairy", amount: 200000, followDays: null },
] as const;

async function seedFieldAgent() {
  const email = process.env.FIELD_AGENT_EMAIL?.trim().toLowerCase();
  const password = process.env.FIELD_AGENT_PASSWORD;
  if (!email && !password) return;
  if (!email || !password || password.length < 12) throw new Error("Set both FIELD_AGENT_EMAIL and FIELD_AGENT_PASSWORD (12+ characters).");
  const passwordHash = await hash(password, 12);
  const worker = await prisma.user.upsert({
    where: { email },
    update: { passwordHash, isActive: true, role: "ASHA_WORKER" },
    create: { email, name: "Demo Field Agent", passwordHash, role: "ASHA_WORKER" },
  });
  const scheme = await prisma.loanScheme.findFirst({ where: { isActive: true, name: { contains: "MUDRA Yojana", mode: "insensitive" } }, orderBy: { name: "desc" }, select: { id: true } });
  for (const v of VILLAGERS) {
    const exists = await prisma.ashaCase.findFirst({ where: { workerId: worker.id, village: v.village, applicant: { name: v.name } }, select: { id: true } });
    if (exists) { console.log(`kept   villager ${v.name}`); continue; }
    const applicant = await prisma.user.create({ data: { name: v.name, role: "APPLICANT" }, select: { id: true } });
    const submitted = v.status !== "DRAFT";
    const application = await prisma.application.create({
      data: {
        userId: applicant.id, status: v.status, projectCategory: v.category, trade: v.trade, age: 34, gender: "FEMALE",
        requestedAmount: v.amount, annualIncome: 180000, isNewVenture: false, applicantTags: [],
        loanSchemeId: submitted ? scheme?.id ?? null : null, submittedAt: submitted ? new Date() : null,
      },
      select: { id: true },
    });
    await prisma.ashaCase.create({
      data: {
        workerId: worker.id, applicantId: applicant.id, applicationId: application.id, village: v.village,
        phone: v.phone, contactKind: v.phone ? "SELF" : "NONE", consentedAt: new Date(),
        followUpAt: v.followDays === null ? null : new Date(Date.now() + v.followDays * 86_400_000),
        followUpNote: v.followDays === null ? null : "Made-up demo follow-up",
      },
    });
    if ("rejectedDoc" in v) {
      await prisma.documentUpload.create({
        data: {
          applicationId: application.id, uploadedById: worker.id, type: "ADDRESS_PROOF", status: "REJECTED",
          originalFileName: "demo-address-proof.jpg", storageKey: `demo/${application.id}/address`, mimeType: "image/jpeg",
          sizeBytes: 1024, failureReason: "Made-up demo: the photo is too blurry to read",
        },
      });
    }
    console.log(`added  villager ${v.name} (${v.status})`);
  }
  console.log(`Field agent ready: ${email}`);
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : "Seed failed"); process.exitCode = 1; }).finally(() => prisma.$disconnect());
