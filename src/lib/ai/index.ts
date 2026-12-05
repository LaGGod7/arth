import "server-only";

import { AiRouter, MemoryCache } from "@/lib/ai/router";
import { GeminiProvider } from "@/lib/ai/providers/gemini";
import { GroqProvider } from "@/lib/ai/providers/groq";
import { LyzrProvider } from "@/lib/ai/providers/lyzr";
import { ProviderAiService } from "@/lib/ai/service";
import type { AiCache, Provider } from "@/lib/ai/types";

const registry: Record<string, () => Provider> = {
  gemini: () => new GeminiProvider(),
  groq: () => new GroqProvider(),
  lyzr: () => new LyzrProvider(),
};

/** AI_PROVIDER_ORDER="gemini,groq,lyzr" decides who is tried first. */
export function createProviders(env: NodeJS.ProcessEnv = process.env): Provider[] {
  const names = (env.AI_PROVIDER_ORDER ?? "gemini,groq,lyzr")
    .split(",")
    .map((n) => n.trim().toLowerCase())
    .filter((n) => n in registry);
  return names.map((name) => registry[name]());
}

function createCache(env: NodeJS.ProcessEnv): AiCache {
  if (env.AI_CACHE === "database") {
    // Loaded lazily so tests and the mock never need a database.
    return {
      async get(key) {
        return (await import("@/lib/ai/prisma-cache")).prismaAiCache.get(key);
      },
      async set(key, task, provider, value) {
        return (await import("@/lib/ai/prisma-cache")).prismaAiCache.set(key, task, provider, value);
      },
    };
  }
  return new MemoryCache();
}

let service: ProviderAiService | undefined;

export function getProviderAiService(env: NodeJS.ProcessEnv = process.env) {
  service ??= new ProviderAiService(
    new AiRouter(createProviders(env), {
      timeoutMs: Number(env.AI_PROVIDER_TIMEOUT_MS) || 30_000,
      cache: createCache(env),
    }),
  );
  return service;
}
