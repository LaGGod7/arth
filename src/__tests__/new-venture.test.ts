import { describe, expect, it } from "vitest";

import { loanSchemes } from "../../prisma/loan-schemes";
import { caseFormSchema } from "@/lib/asha/forms";
import { evaluateEligibility } from "@/lib/matching";
import { newVentureFormValue, newVentureSchema } from "@/lib/new-venture";

describe("new-venture answer", () => {
  it("reads yes and no, and treats everything else as not answered", () => {
    expect(newVentureSchema.parse("yes")).toBe(true);
    expect(newVentureSchema.parse("no")).toBe(false);
    for (const v of ["", null, undefined, "true", "YES", "maybe", 1, "<script>"]) expect(newVentureSchema.parse(v)).toBeNull();
  });
  it("round-trips to the select value", () => {
    expect(newVentureFormValue(true)).toBe("yes");
    expect(newVentureFormValue(false)).toBe("no");
    expect(newVentureFormValue(null)).toBe("");
    expect(newVentureFormValue(undefined)).toBe("");
  });
  it("is accepted by the assisted-application form and defaults to not answered", () => {
    const form = { name: "Asha", village: "Hubballi", phone: "", contactKind: "NONE", contactName: "", projectCategory: "trading", trade: "", age: "", gender: "", annualIncome: "", requestedAmount: "", applicantTags: [] };
    expect(caseFormSchema.parse({ ...form, isNewVenture: "yes" }).isNewVenture).toBe(true);
    expect(caseFormSchema.parse(form).isNewVenture).toBeNull();
  });
});

describe("Stand-Up India with the new answer", () => {
  const seed = loanSchemes.find((s) => s.slug === "stand-up-india")!;
  const scheme = { ...seed, id: "s", minAmount: Number(seed.minAmount), maxAmount: Number(seed.maxAmount) } as never;
  const applicant = { projectCategory: "trading", requestedAmount: 2_000_000, annualIncome: 500_000, trade: null, gender: "FEMALE", age: 35, applicantTags: [] as string[] };

  it("asks for the answer instead of guessing when it is blank", () => {
    expect(evaluateEligibility({ ...applicant, isNewVenture: null }, scheme).status).toBe("INFORMATION_MISSING");
  });
  it("is eligible for a new venture led by a woman, and not for a running business", () => {
    expect(evaluateEligibility({ ...applicant, isNewVenture: true }, scheme).status).toBe("ELIGIBLE");
    expect(evaluateEligibility({ ...applicant, isNewVenture: false }, scheme).status).toBe("INELIGIBLE");
  });
});
