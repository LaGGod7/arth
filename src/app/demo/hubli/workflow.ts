import { canTransitionApplication } from "@/lib/application-status";

export const schemes = {
  nbcfdc: { name: "NBCFDC General Term Loan", amount: "₹1,50,000", purpose: "Two sewing machines and a cutting table" },
  mudra: { name: "MUDRA Shishu", amount: "₹50,000", purpose: "A sewing machine" },
  pmegp: { name: "PMEGP Services", amount: "₹2,00,000", purpose: "Set up a new tailoring studio" },
};

export const certificates = ["Income certificate", "OBC certificate"] as const;
export const labels = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

type Stage = keyof typeof labels;
type Event = { stage: Stage; time: number; note: string };
export type Case = {
  reference: string;
  scheme: keyof typeof schemes;
  stage: Stage;
  verified: string[];
  history: Event[];
};

export function draft(): Case {
  return {
    reference: "HBL-" + crypto.randomUUID().slice(0, 8).toUpperCase(),
    scheme: "nbcfdc", stage: "DRAFT", verified: [], history: [],
  };
}

export function advance(file: Case, action: string, value: string, officer: boolean): Case | null {
  function record(stage: Stage, note: string): Case {
    return { ...file, stage, history: [...file.history, { stage, time: Date.now(), note }] };
  }
  if ((action === "submit" || action === "assist") && file.stage === "DRAFT" && Object.hasOwn(schemes, value)) {
    const actor = action === "assist" ? "ASHA worker" : "Applicant";
    return { ...record("SUBMITTED", actor + " submitted to Hubli Branch."), scheme: value as Case["scheme"] };
  }
  if (!officer) return null;
  if (action === "reset") return draft();
  if (action === "verify" && file.stage === "UNDER_REVIEW" &&
      certificates.some(name => name === value) && !file.verified.includes(value)) {
    return { ...record(file.stage, "Officer verified " + value + "."), verified: [...file.verified, value] };
  }
  if (action !== "UNDER_REVIEW" && action !== "APPROVED" && action !== "REJECTED") return null;
  if (!canTransitionApplication(file.stage, action)) return null;
  if (action === "APPROVED" && !certificates.every(name => file.verified.includes(name))) return null;
  const note = value.trim().slice(0, 240);
  if (action === "REJECTED" && !note) return null;
  return record(action, note || (action === "APPROVED" ? "Officer approved the demo application." : "Officer started review."));
}
