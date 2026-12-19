import { beforeEach, expect, it, vi } from "vitest";
import { inHubli } from "@/lib/hubli-demo";
import { reviewDecision, submittedReview } from "@/app/demo/hubli/workflow";
import { chooseHubliDemo, submitHubliDemo } from "@/app/(applicant)/hubli-actions";

const tx = vi.hoisted(() => ({
  application: { updateMany: vi.fn() },
  loanScheme: { findUniqueOrThrow: vi.fn() },
  hubliCustomerDemo: { upsert: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: { ...tx, $transaction: (run: (t: typeof tx) => unknown) => run(tx) } }));
vi.mock("@/lib/auth/guards", () => ({ requireApplicant: async () => ({ id: "owner" }) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw Error("not-found"); }, redirect: (path: string) => { throw Error(path); },
}));
beforeEach(() => vi.clearAllMocks());

it("limits the demo to Hubli searches even when a distant city uses the maximum radius", async () => {
  expect(inHubli(15.3518378, 75.1379848, 1)).toBe(true);
  expect(inHubli(15.36, 75.12, 5)).toBe(true);
  expect(inHubli(15.4589, 75.0078, 500)).toBe(false);
  expect(inHubli(12.97, 77.59, 500)).toBe(false);
  expect(inHubli(NaN, 75.137, 50)).toBe(false);
  await expect(chooseHubliDemo("id", "scheme", 15.4589, 75.0078, 500)).rejects.toThrow("not-found");
  expect(tx.application.updateMany).not.toHaveBeenCalled();
});

it("selects only the owner's matching draft and clears regular branch preferences", async () => {
  tx.application.updateMany.mockResolvedValue({ count: 1 });
  await expect(chooseHubliDemo("id", "scheme", 15.35, 75.138, 10)).rejects.toThrow("saved=branch");
  expect(tx.application.updateMany).toHaveBeenCalledWith({
    where: { id: "id", userId: "owner", status: "DRAFT", loanSchemeId: "scheme", loanScheme: { isActive: true } },
    data: { hubliDemoSelected: true, channelPartnerId: null, preferredBankId: null },
  });
});

it("refuses stale and unowned submissions", async () => {
  tx.application.updateMany.mockResolvedValue({ count: 0 });
  await expect(submitHubliDemo("id", "scheme")).rejects.toThrow("not-found");
  expect(tx.hubliCustomerDemo.upsert).not.toHaveBeenCalled();
});

it("stores one isolated review per draft without changing the lender status", async () => {
  tx.application.updateMany.mockResolvedValue({ count: 1 });
  tx.loanScheme.findUniqueOrThrow.mockResolvedValue({ name: "Scheme" });
  await expect(submitHubliDemo("id", "scheme")).rejects.toThrow("#hubli");
  expect(tx.application.updateMany).toHaveBeenCalledWith({
    where: expect.objectContaining({ userId: "owner", hubliDemoSelected: true, status: "DRAFT", loanSchemeId: "scheme", channelPartnerId: null, preferredBankId: null }),
    data: { updatedAt: expect.any(Date) },
  });
  expect(tx.hubliCustomerDemo.upsert).toHaveBeenCalledWith({
    where: { applicationId: "id" }, update: {},
    create: { reference: expect.stringMatching(/^HBL-/), applicationId: "id", schemeName: "Scheme", review: expect.objectContaining({ stage: "SUBMITTED" }) },
  });
  expect(reviewDecision(submittedReview("Applicant"), "reset", "")).toBeNull();
});
