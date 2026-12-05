/**
 * Sends one tiny request to each configured AI provider and prints the result.
 * Run with: npm run ai:check
 * Uses no database. The key is never printed.
 */
import "dotenv/config";

import { GeminiProvider } from "@/lib/ai/providers/gemini";
import { GroqProvider } from "@/lib/ai/providers/groq";
import { LyzrProvider } from "@/lib/ai/providers/lyzr";
import type { Provider } from "@/lib/ai/types";

const system = 'Reply with one JSON object only, no prose: {"answer": string}.';
const user = "What is 2 + 2? Put the digit in answer.";

/** Lists the models this key can use, so a wrong default name is easy to fix. */
async function listModels(name: string): Promise<void> {
  try {
    if (name === "gemini") {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
        headers: { "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
      });
      if (!res.ok) return console.log(`  Could not list models (HTTP ${res.status}).`);
      const data = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
      const names = (data.models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
        .map((m) => m.name.replace("models/", ""))
        .filter((n) => n.includes("flash"));
      console.log(`  Gemini flash models for your key: ${names.join(", ") || "none found"}`);
      console.log("  Set GEMINI_MODEL in .env to one of these (a plain name like gemini-...-flash).");
    } else {
      const res = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { authorization: `Bearer ${process.env.GROQ_API_KEY ?? ""}` },
      });
      if (!res.ok) return console.log(`  Could not list models (HTTP ${res.status}).`);
      const data = (await res.json()) as { data?: { id: string }[] };
      const names = (data.data ?? []).map((m) => m.id).filter((id) => !/whisper|guard|tts|orpheus/i.test(id));
      console.log(`  Groq chat models for your key: ${names.join(", ") || "none found"}`);
      console.log("  Set GROQ_MODEL in .env to one of these.");
    }
  } catch {
    console.log("  Could not list models (network error).");
  }
}

async function check(provider: Provider): Promise<boolean> {
  if (!provider.configured()) {
    console.log(`- ${provider.name}: SKIPPED (no API key in .env)`);
    return false;
  }
  const started = Date.now();
  try {
    const text = await provider.complete({ system, user, timeoutMs: 30_000 });
    const parsed = JSON.parse(text.replace(/^```(?:json)?|```$/gm, "").trim()) as { answer?: unknown };
    const ms = Date.now() - started;
    console.log(`- ${provider.name}: OK in ${ms} ms, answer = ${JSON.stringify(parsed.answer)}`);
    return true;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const status = (error as { status?: number }).status;
    console.log(`- ${provider.name}: FAILED${status ? ` (HTTP ${status})` : ""}: ${reason}`);
    if (status === 400 || status === 404) await listModels(provider.name);
    if (status === 401 || status === 403) console.log("  The key was rejected. Re-copy it into .env.");
    if (status === 429) console.log("  Rate limited. Wait a minute and try again.");
    return false;
  }
}

async function main() {
  console.log("Checking AI providers...");
  const providers = [new GeminiProvider(), new GroqProvider(), new LyzrProvider()].filter((p) => p.configured());
  const results = [] as boolean[];
  for (const p of providers) results.push(await check(p));
  const working = results.filter(Boolean).length;
  console.log(working ? `\n${working} of ${providers.length} configured providers working.` : "\nNo provider is working yet.");
  process.exit(working ? 0 : 1);
}

void main();
