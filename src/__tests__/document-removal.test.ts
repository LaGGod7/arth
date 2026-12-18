import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  destroy: vi.fn(), remove: vi.fn(), refresh: vi.fn(), rollback: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("cloudinary", () => ({ v2: { config: vi.fn(), uploader: { destroy: mocks.destroy } } }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.refresh }));
vi.mock("@/lib/auth/guards", () => ({ requireApplicant: async () => ({ id: "owner" }) }));
vi.mock("@/lib/ai-service", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: async (run: (tx: unknown) => Promise<void>) => {
      try {
        await run({ documentUpload: { delete: mocks.remove } });
      } catch (error) {
        mocks.rollback();
        throw error;
      }
    },
  },
}));

import { removeDocumentAction } from "@/app/(applicant)/documents/actions";

beforeEach(() => {
  vi.resetAllMocks();
  for (const key of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
    vi.stubEnv(key, "test");
  }
  mocks.remove.mockResolvedValue({
    storageKey: "app/synthetic", storageResourceType: "image", storageDeliveryType: "authenticated",
  });
});

it.each(["ok", "not found"])("cleans up the scoped record and invalidates the asset (%s)", async result => {
  mocks.destroy.mockResolvedValue({ result });
  expect(await removeDocumentAction("app", "file")).toEqual({ success: true });
  expect(mocks.remove.mock.calls[0][0].where).toMatchObject({
    id: "file", applicationId: "app", application: { userId: "owner", status: { in: ["DRAFT", "SUBMITTED"] } },
    status: { not: "PROCESSING" }, storageProvider: "cloudinary",
  });
  expect(mocks.destroy).toHaveBeenCalledWith("app/synthetic", expect.objectContaining({
    resource_type: "image", type: "authenticated", invalidate: true,
  }));
  expect(mocks.refresh).toHaveBeenCalledWith("/applications/new");
  expect(mocks.refresh).toHaveBeenCalledWith("/admin/applications/app");
  expect(mocks.rollback).not.toHaveBeenCalled();
});

it("never calls storage if the owner and document filter fails", async () => {
  mocks.remove.mockRejectedValue(new Error("Record not found"));
  expect((await removeDocumentAction("other", "file")).success).toBeFalsy();
  expect(mocks.destroy).not.toHaveBeenCalled();
});

it.each(["failure", "timeout"])("rolls back if storage does not confirm deletion (%s)", async result => {
  if (result === "timeout") mocks.destroy.mockRejectedValue(new Error(result));
  else mocks.destroy.mockResolvedValue({ result });
  expect((await removeDocumentAction("app", "file")).success).toBeFalsy();
  expect(mocks.rollback).toHaveBeenCalledOnce();
  expect(mocks.refresh).not.toHaveBeenCalled();
});
