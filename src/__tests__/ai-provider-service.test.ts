import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AiRouter } from "@/lib/ai/router";
import { ProviderAiService } from "@/lib/ai/service";
import type { Provider } from "@/lib/ai/types";

const provider = (name: string, reply: string, files = true): Provider => ({
  name,
  supportsFiles: files,
  configured: () => true,
  complete: async () => reply,
});

describe("ProviderAiService", () => {
  it("never returns a gender from the model and asks for confirmation", async () => {
    const reply = JSON.stringify({ project_category: "Service", requested_amount: 50000, annual_income: 0, trade: "tailoring", gender: "Female", confidence: 0.9 });
    const service = new ProviderAiService(new AiRouter([provider("p", reply)]));
    const intent = await service.extractApplicantIntent({ transcript: "I need 50000 for a tailoring shop", language: "en" });
    expect(intent.gender).toBeNull();
    expect(intent.suggested_gender).toBeNull();
    expect(intent.requires_gender_confirmation).toBe(true);
    expect(intent.annual_income).toBeNull();
    expect(intent.requested_amount).toBe(50000);
  });

  it("rejects a statement that does not reconcile and uses the next provider", async () => {
    const bad = JSON.stringify({ opening_balance: 0, closing_balance: 5000, rows: [{ date: "2026-06-01", description: "x", amount: 100, direction: "in" }] });
    const good = JSON.stringify({ opening_balance: 0, closing_balance: 100, rows: [{ date: "2026-06-01", description: "x", amount: 100, direction: "in" }] });
    const service = new ProviderAiService(new AiRouter([provider("a", bad), provider("b", good)]));
    const result = await service.extractStatement({ mimeType: "application/pdf", base64: "AAA" });
    expect(result.provider).toBe("b");
    expect(result.data.rows).toHaveLength(1);
  });

  it("rejects an explanation with an invented figure", async () => {
    const invented = JSON.stringify({ text: "Your EMI is 15000." });
    const honest = JSON.stringify({ text: "Your EMI is 9964." });
    const service = new ProviderAiService(new AiRouter([provider("a", invented, false), provider("b", honest, false)]));
    expect(await service.explainFacts({ emi: 9964 })).toContain("9964");
  });

  it("reports readiness in health()", async () => {
    const service = new ProviderAiService(new AiRouter([provider("a", "{}")]));
    expect((await service.health()).status).toContain("a");
  });
});
