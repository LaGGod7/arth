import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

import { GeminiProvider } from "@/lib/ai/providers/gemini";
import { GroqProvider } from "@/lib/ai/providers/groq";
import { LyzrProvider } from "@/lib/ai/providers/lyzr";
import { AiRouter } from "@/lib/ai/router";
import { checkStatement, explainSchema, checkExplanation } from "@/lib/ai/tasks";
import { AllProvidersFailed, ProviderError, type Provider } from "@/lib/ai/types";
import { unmatchedNumber } from "@/lib/ai/verify-numbers";

const schema = z.object({ answer: z.string() });
const base = { task: "t", promptVersion: "1", system: "s", user: "u", schema };

function fake(name: string, replies: (string | Error)[], opts: { files?: boolean; configured?: boolean } = {}): Provider & { calls: number } {
  let i = 0;
  const provider = {
    name,
    supportsFiles: opts.files ?? false,
    calls: 0,
    configured: () => opts.configured ?? true,
    async complete() {
      provider.calls += 1;
      const reply = replies[Math.min(i++, replies.length - 1)];
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
  return provider;
}

describe("AiRouter", () => {
  it("falls back to the next provider on a rate limit", async () => {
    const a = fake("a", [new ProviderError("HTTP 429", true, 429)]);
    const b = fake("b", ['{"answer":"ok"}']);
    const result = await new AiRouter([a, b]).run(base);
    expect(result).toMatchObject({ provider: "b", cached: false, value: { answer: "ok" } });
  });

  it("skips a provider on cooldown, then retries it after the cooldown", async () => {
    let now = 0;
    const a = fake("a", [new ProviderError("down", true), '{"answer":"a"}']);
    const b = fake("b", ['{"answer":"b"}']);
    const router = new AiRouter([a, b], { cooldownMs: 1000, now: () => now, cache: { get: async () => undefined, set: async () => {} } });
    await router.run(base);
    expect(a.calls).toBe(1);
    await router.run(base);
    expect(a.calls).toBe(1); // still cooling down
    now = 2000;
    const third = await router.run(base);
    expect(third.provider).toBe("a");
  });

  it("tries the next provider when the reply is not valid JSON or fails the schema", async () => {
    const a = fake("a", ["not json"]);
    const b = fake("b", ['{"wrong":1}']);
    const c = fake("c", ['```json\n{"answer":"fine"}\n```']);
    expect((await new AiRouter([a, b, c]).run(base)).provider).toBe("c");
  });

  it("rejects a schema-valid answer that fails the extra check", async () => {
    const a = fake("a", ['{"answer":"bad"}']);
    const b = fake("b", ['{"answer":"good"}']);
    const result = await new AiRouter([a, b]).run({ ...base, validate: (v) => (v.answer === "bad" ? "no" : null) });
    expect(result.provider).toBe("b");
  });

  it("returns a cached answer without calling a provider", async () => {
    const a = fake("a", ['{"answer":"first"}']);
    const router = new AiRouter([a]);
    await router.run(base);
    const again = await router.run(base);
    expect(again).toMatchObject({ cached: true, provider: "cache", value: { answer: "first" } });
    expect(a.calls).toBe(1);
  });

  it("does not reuse the cache across prompt versions", async () => {
    const a = fake("a", ['{"answer":"x"}']);
    const router = new AiRouter([a]);
    await router.run(base);
    await router.run({ ...base, promptVersion: "2" });
    expect(a.calls).toBe(2);
  });

  it("sends files only to providers that can read them", async () => {
    const text = fake("text", ['{"answer":"t"}']);
    const vision = fake("vision", ['{"answer":"v"}'], { files: true });
    const result = await new AiRouter([text, vision]).run({ ...base, file: { mimeType: "application/pdf", base64: "AAA" } });
    expect(result.provider).toBe("vision");
    expect(text.calls).toBe(0);
  });

  it("fails with provider names only, never the content", async () => {
    const a = fake("a", [new ProviderError("HTTP 500", true, 500)]);
    const error = await new AiRouter([a]).run({ ...base, user: "secret statement text" }).catch((e) => e);
    expect(error).toBeInstanceOf(AllProvidersFailed);
    expect(error.message).toContain("a");
    expect(error.message).not.toContain("secret");
  });

  it("fails clearly when no provider is configured", async () => {
    const a = fake("a", ["{}"], { configured: false });
    await expect(new AiRouter([a]).run(base)).rejects.toBeInstanceOf(AllProvidersFailed);
    expect(a.calls).toBe(0);
  });
});

describe("number and statement checks", () => {
  it("accepts figures that come from the facts and rejects invented ones", () => {
    const facts = [196000, 9964, 26];
    expect(unmatchedNumber("Average inflow is 1,96,000 and the EMI is 9,964, about 26 percent. Six of 6 months.", facts)).toBeNull();
    expect(unmatchedNumber("The EMI is 12,500.", facts)).toMatch(/12,500/);
  });

  it("rejects an explanation containing an unknown figure", () => {
    const check = checkExplanation([37667]);
    expect(check(explainSchema.parse({ text: "You keep about 37667 a month." }))).toBeNull();
    expect(check(explainSchema.parse({ text: "You keep about 50000 a month." }))).not.toBeNull();
  });

  it("requires extracted rows to reproduce the printed balances", () => {
    const rows = [
      { date: "2026-06-01", description: "sale", amount: 1000, direction: "in" as const, balance: null },
      { date: "2026-06-02", description: "rent", amount: 400, direction: "out" as const, balance: null },
    ];
    expect(checkStatement({ opening_balance: 500, closing_balance: 1100, rows })).toBeNull();
    expect(checkStatement({ opening_balance: 500, closing_balance: 9999, rows })).toMatch(/reconcile/);
    expect(checkStatement({ opening_balance: null, closing_balance: null, rows })).toBeNull();
  });
});

describe("providers", () => {
  const ok = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;

  it("calls Gemini with a key header, a system prompt and the file", async () => {
    const fetchImpl = ok({ candidates: [{ content: { parts: [{ text: '{"answer":"g"}' }] } }] });
    const gemini = new GeminiProvider({ apiKey: "k", model: "m", fetchImpl });
    const text = await gemini.complete({ system: "sys", user: "usr", file: { mimeType: "application/pdf", base64: "QUJD" }, timeoutMs: 1000 });
    expect(text).toBe('{"answer":"g"}');
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/models/m:generateContent");
    expect(url).not.toContain("key=");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("k");
    const body = JSON.parse(init.body as string);
    expect(body.generationConfig.temperature).toBe(0);
    expect(body.contents[0].parts[1].inlineData.data).toBe("QUJD");
  });

  it("calls Groq with a bearer token and JSON mode, and reports 429 as transient", async () => {
    const fetchImpl = ok({ choices: [{ message: { content: '{"answer":"q"}' } }] });
    const groq = new GroqProvider({ apiKey: "gsk_x", model: "m", fetchImpl });
    expect(await groq.complete({ system: "s", user: "u", timeoutMs: 1000 })).toBe('{"answer":"q"}');
    const init = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer gsk_x");
    expect(JSON.parse(init.body as string).response_format).toEqual({ type: "json_object" });

    const limited = new GroqProvider({ apiKey: "k", fetchImpl: vi.fn(async () => new Response("{}", { status: 429 })) as unknown as typeof fetch });
    await expect(limited.complete({ system: "s", user: "u", timeoutMs: 1000 })).rejects.toMatchObject({ transient: true, status: 429 });
  });

  it("calls a Lyzr agent with an x-api-key header, a fresh session and the documented body", async () => {
    const fetchImpl = ok({ response: '{"answer":"q"}' });
    const lyzr = new LyzrProvider({ apiKey: "key-1", agentId: "agent_123456", fetchImpl });
    expect(lyzr.configured()).toBe(true);
    expect(await lyzr.complete({ system: "sys", user: "usr", timeoutMs: 1000 })).toBe('{"answer":"q"}');
    await lyzr.complete({ system: "sys", user: "usr", timeoutMs: 1000 });
    const calls = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0][0]).toBe("https://agent-prod.studio.lyzr.ai/v3/agent/agent_123456/chat");
    const init = calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("key-1");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ agent_id: "agent_123456", user_id: "arth-service" });
    expect(body.message).toContain("sys");
    expect(body.message).toContain("usr");
    expect(JSON.parse(calls[1][1].body as string).session_id).not.toBe(body.session_id);
    const limited = new LyzrProvider({ apiKey: "k", agentId: "agent_123456", fetchImpl: vi.fn(async () => new Response("{}", { status: 429 })) as unknown as typeof fetch });
    await expect(limited.complete({ system: "s", user: "u", timeoutMs: 1000 })).rejects.toMatchObject({ transient: true, status: 429 });
    const empty = new LyzrProvider({ apiKey: "k", agentId: "agent_123456", fetchImpl: ok({ response: "" }) });
    await expect(empty.complete({ system: "s", user: "u", timeoutMs: 1000 })).rejects.toMatchObject({ transient: false });
  });

  it("does not use Lyzr without a key and a well-formed agent id", () => {
    expect(new LyzrProvider({ apiKey: "", agentId: "agent_123456" }).configured()).toBe(false);
    expect(new LyzrProvider({ apiKey: "k", agentId: "" }).configured()).toBe(false);
    expect(new LyzrProvider({ apiKey: "k", agentId: "../../admin" }).configured()).toBe(false);
  });

  it("is not configured without a key", () => {
    expect(new GeminiProvider({ apiKey: "" }).configured()).toBe(false);
    expect(new GroqProvider({ apiKey: "" }).configured()).toBe(false);
  });
});
