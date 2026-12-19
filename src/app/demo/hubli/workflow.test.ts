import { expect, it } from "vitest";
import { advance, certificates, draft } from "./workflow";

const submitted = advance(draft(), "submit", "nbcfdc", false)!;
const review = advance(submitted, "UNDER_REVIEW", "", true)!;

it("records assisted submissions and locks the scheme for every view", () => {
  const file = advance(draft(), "assist", "mudra", false)!;
  expect(file.history[0].note).toContain("ASHA worker");
  expect(file.scheme).toBe("mudra");
  expect(advance(file, "submit", "nbcfdc", false)).toBeNull();
  expect(advance(file, "assist", "pmegp", false)).toBeNull();
});

it("limits the applicant to submitting one valid draft", () => {
  expect(advance(draft(), "submit", "constructor", false)).toBeNull();
  expect(advance(submitted, "submit", "mudra", false)).toBeNull();
  for (const action of ["UNDER_REVIEW", "APPROVED", "reset", "verify", "REJECTED"]) {
    expect(advance(submitted, action, certificates[0], false)).toBeNull();
  }
});

it("requires review and two distinct certificates before approval", () => {
  expect(advance(submitted, "APPROVED", "", true)).toBeNull();
  expect(advance(review, "verify", "unknown", true)).toBeNull();
  const partial = advance(review, "verify", certificates[0], true)!;
  expect(advance(partial, "verify", certificates[0], true)).toBeNull();
  expect(advance(partial, "APPROVED", "", true)).toBeNull();
  const complete = advance(partial, "verify", certificates[1], true)!;
  const approved = advance(complete, "APPROVED", "", true)!;
  expect(approved.history.map(event => event.stage)).toEqual([
    "SUBMITTED", "UNDER_REVIEW", "UNDER_REVIEW", "UNDER_REVIEW", "APPROVED",
  ]);
  expect(advance(approved, "DISBURSED", "", true)).toBeNull();
  const fresh = advance(approved, "reset", "", true)!;
  expect(fresh.reference).not.toBe(approved.reference);
  expect(fresh.history).toEqual([]);
});

it("records rejection reasons and supports another review", () => {
  expect(advance(review, "REJECTED", " ", true)).toBeNull();
  const rejected = advance(review, "REJECTED", "Check income", true)!;
  expect(rejected.history.at(-1)?.note).toBe("Check income");
  expect(advance(rejected, "UNDER_REVIEW", "", true)?.stage).toBe("UNDER_REVIEW");
});
