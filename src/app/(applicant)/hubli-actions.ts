"use server";

import { notFound, redirect } from "next/navigation";
import { requireApplicant } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { inHubli } from "@/lib/hubli-demo";
import { submittedReview } from "@/app/demo/hubli/workflow";

export async function chooseHubliDemo(id: string, schemeId: string, latitude: number, longitude: number, radius: number) {
  const user = await requireApplicant();
  if (typeof id !== "string" || typeof schemeId !== "string" || !inHubli(latitude, longitude, radius)) notFound();
  const changed = await prisma.application.updateMany({
    where: { id, userId: user.id, status: "DRAFT", loanSchemeId: schemeId, loanScheme: { isActive: true } },
    data: { hubliDemoSelected: true, channelPartnerId: null, preferredBankId: null },
  });
  if (changed.count !== 1) notFound();
  redirect("/applications/new?applicationId=" + encodeURIComponent(id) + "&saved=branch");
}

export async function submitHubliDemo(id: string, schemeId: string) {
  const user = await requireApplicant();
  if (typeof id !== "string" || typeof schemeId !== "string") notFound();
  const success = await prisma.$transaction(async tx => {
    // Lock and recheck the saved choice before taking a snapshot. No real status changes.
    const changed = await tx.application.updateMany({
      where: { id, userId: user.id, status: "DRAFT", loanSchemeId: schemeId, loanScheme: { isActive: true },
        hubliDemoSelected: true, channelPartnerId: null, preferredBankId: null },
      data: { updatedAt: new Date() },
    });
    if (changed.count !== 1) return false;
    const scheme = await tx.loanScheme.findUniqueOrThrow({ where: { id: schemeId }, select: { name: true } });
    await tx.hubliCustomerDemo.upsert({
      where: { applicationId: id }, update: {},
      create: { reference: "HBL-" + crypto.randomUUID().slice(0, 13).toUpperCase(),
        applicationId: id, schemeName: scheme.name, review: submittedReview("Applicant") },
    });
    return true;
  });
  if (!success) notFound();
  redirect("/applications/new?applicationId=" + encodeURIComponent(id) + "#hubli");
}
