"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cookieName, demoSettings, isOfficer, updateCase } from "./store";
import { prisma } from "@/lib/prisma";
import { reviewDecision, type Review } from "./workflow";

const desk = "/demo/hubli/officer";

export async function decideCustomer(reference: string, revision: number, action: string, data: FormData) {
  const demo = await demoSettings();
  if (demo.local || !await isOfficer(demo.session)) redirect(desk);
  if (typeof reference !== "string" || !Number.isInteger(revision)) redirect(desk);
  const row = await prisma.hubliCustomerDemo.findUnique({ where: { reference }, select: { review: true, revision: true } });
  const value = String(data.get("value") ?? "");
  if (action === "REJECTED" && !["Sample certificate needs correction.", "Sample application is incomplete."].includes(value)) redirect(desk);
  const next = row && row.revision === revision &&
    reviewDecision(row.review as Review, action, action === "verify" || action === "REJECTED" ? value : "");
  const result = next && await prisma.hubliCustomerDemo.updateMany({
    where: { reference, revision }, data: { review: next, revision: { increment: 1 } },
  });
  redirect(desk + "?reference=" + encodeURIComponent(reference) + (result && result.count === 1 ? "" : "&error=changed"));
}

export async function signIn(data: FormData) {
  const { pin, session } = await demoSettings();
  if (data.get("pin") !== pin) redirect(desk + "?error=pin");
  (await cookies()).set(cookieName, session, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", maxAge: 3600, path: "/demo/hubli" });
  redirect(desk);
}

export async function signOut() {
  await demoSettings();
  (await cookies()).set(cookieName, "", { path: "/demo/hubli", maxAge: 0 });
  redirect(desk);
}

export async function change(version: string, action: string, data: FormData) {
  const demo = await demoSettings();
  const officer = action !== "submit" && action !== "assist";
  if (officer && !(await isOfficer(demo.session))) redirect(desk);
  const destination = officer ? desk : action === "assist" ? "/demo/hubli/asha" : "/demo/hubli";
  const success = (officer || data.get("branch") === "hubli") &&
    await updateCase(demo, version, action, String(data.get("value") ?? ""), officer);
  redirect(destination + (success ? "" : "?error=changed"));
}
