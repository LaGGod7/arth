import { expect, it, vi } from "vitest";
import { AiRouter } from "@/lib/ai/router";
import { ProviderAiService } from "@/lib/ai/service";
import type { CompletionRequest } from "@/lib/ai/types";

vi.mock("server-only", () => ({}));

const income = {
  doc_type: "income", name: "Sample Applicant", annual_income: 180000,
  category: null, valid_until: "2027-03-31", raw_confidence: 0.91,
};
const request = {
  docType: "income" as const, filename: "private.pdf",
  file: new Blob(["%PDF-fixture"], { type: "application/pdf" }),
};

function setup(reply: unknown) {
  const cache = { get: vi.fn(), set: vi.fn() };
  const other = { name: "other", supportsFiles: true, configured: () => true, complete: vi.fn() };
  const complete = vi.fn<(request: CompletionRequest) => Promise<string>>().mockResolvedValue(JSON.stringify(reply));
  const gemini = { ...other, name: "gemini", complete };
  const service = new ProviderAiService(new AiRouter([other, gemini], { cache }));
  return { service, complete, cache, other };
}

it("keeps PDF income results unverified and out of shared caches and other providers", async () => {
  const { service, complete, cache, other } = setup({ ...income, income_verified: true });
  const result = await service.ocrCertificate(request);
  expect(result.income_verified).toBe(false);
  expect(result.extracted_fields.annual_income).toBe(180000);
  expect(complete.mock.calls[0][0].file?.base64).toBe(Buffer.from("%PDF-fixture").toString("base64"));
  expect(JSON.stringify(complete.mock.calls)).not.toContain(request.filename);
  expect(other.complete).not.toHaveBeenCalled();
  expect(cache.get).not.toHaveBeenCalled();
  expect(cache.set).not.toHaveBeenCalled();
});

it("reads a JPEG caste certificate without populating income", async () => {
  const { service } = setup({ ...income, doc_type: "caste", category: "OBC", annual_income: null });
  const file = new Blob([new Uint8Array([255, 216, 255])], { type: "image/jpeg" });
  const result = await service.ocrCertificate({ file, docType: "caste", filename: "sample.jpg" });
  expect(result.extracted_fields).toMatchObject({ category: "OBC", annual_income: null });
});

it.each([{}, { ...income, annual_income: -1 }, { ...income, category: "OBC" },
  { ...income, doc_type: "caste" }, { ...income, valid_until: "2026-02-31" },
])("rejects missing, inconsistent or invalid fields", async reply => {
  const { service } = setup(reply);
  await expect(service.ocrCertificate(request)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
});

it("checks the file signature before sending bytes", async () => {
  const { service, complete } = setup(income);
  const file = new Blob(["invalid"], { type: "image/jpeg" });
  await expect(service.ocrCertificate({ ...request, file })).rejects.toMatchObject({ code: "INVALID_REQUEST" });
  expect(complete).not.toHaveBeenCalled();
});
