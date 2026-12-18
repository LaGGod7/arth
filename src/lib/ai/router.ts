import { createHash } from "node:crypto";

import {
  AllProvidersFailed,
  ProviderError,
  type AiCache,
  type Provider,
  type RunOptions,
  type RunResult,
} from "@/lib/ai/types";

export class MemoryCache implements AiCache {
  private readonly entries = new Map<string, unknown>();
  async get(key: string) {
    return this.entries.get(key);
  }
  async set(key: string, _task: string, _provider: string, value: unknown) {
    this.entries.set(key, value);
  }
}

export interface RouterOptions {
  timeoutMs?: number;
  /** How long a provider is skipped after a transient failure. */
  cooldownMs?: number;
  cache?: AiCache;
  now?: () => number;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(trimmed);
}

/**
 * Tries providers in order. A provider that is rate limited, down or slow is
 * skipped for a while. Every answer must pass its schema (and any extra check)
 * before it is accepted, otherwise the next provider is tried. Only provider
 * names and short reasons are ever reported, never prompts or replies.
 */
export class AiRouter {
  private readonly cooldownUntil = new Map<string, number>();
  private readonly timeoutMs: number;
  private readonly cooldownMs: number;
  private readonly cache: AiCache;
  private readonly now: () => number;

  constructor(
    private readonly providers: Provider[],
    options: RouterOptions = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.cooldownMs = options.cooldownMs ?? 120_000;
    this.cache = options.cache ?? new MemoryCache();
    this.now = options.now ?? Date.now;
  }

  availableProviders(): { name: string; configured: boolean; coolingDown: boolean; supportsFiles: boolean }[] {
    const now = this.now();
    return this.providers.map((p) => ({
      name: p.name,
      configured: p.configured(),
      coolingDown: (this.cooldownUntil.get(p.name) ?? 0) > now,
      supportsFiles: p.supportsFiles,
    }));
  }

  private cacheKey<T>(options: RunOptions<T>) {
    const hash = createHash("sha256");
    hash.update([options.task, options.promptVersion, options.system, options.user, options.file?.mimeType ?? ""].join("\u0000"));
    if (options.file) hash.update(options.file.base64);
    return hash.digest("hex");
  }

  async run<T>(options: RunOptions<T>): Promise<RunResult<T>> {
    const key = options.privateProvider ? null : this.cacheKey(options);
    const cached = key ? await this.cache.get(key) : undefined;
    if (cached !== undefined) {
      const parsed = options.schema.safeParse(cached);
      if (parsed.success) return { value: parsed.data, provider: "cache", cached: true };
    }

    const attempts: { provider: string; reason: string }[] = [];
    for (const provider of this.providers) {
      if (options.privateProvider && provider.name !== options.privateProvider) continue;
      if (!provider.configured()) continue;
      if (options.file && !provider.supportsFiles) {
        attempts.push({ provider: provider.name, reason: "cannot read files" });
        continue;
      }
      if ((this.cooldownUntil.get(provider.name) ?? 0) > this.now()) {
        attempts.push({ provider: provider.name, reason: "cooling down" });
        continue;
      }
      try {
        const raw = await provider.complete({
          system: options.system,
          user: options.user,
          file: options.file,
          timeoutMs: options.timeoutMs ?? this.timeoutMs,
        });
        let json: unknown;
        try {
          json = extractJson(raw);
        } catch {
          attempts.push({ provider: provider.name, reason: "reply was not JSON" });
          continue;
        }
        const parsed = options.schema.safeParse(json);
        if (!parsed.success) {
          attempts.push({ provider: provider.name, reason: "reply did not match the schema" });
          continue;
        }
        const problem = options.validate?.(parsed.data);
        if (problem) {
          attempts.push({ provider: provider.name, reason: `rejected: ${problem}` });
          continue;
        }
        if (key) await this.cache.set(key, options.task, provider.name, parsed.data);
        return { value: parsed.data, provider: provider.name, cached: false };
      } catch (error) {
        const transient = error instanceof ProviderError ? error.transient : true;
        if (transient) this.cooldownUntil.set(provider.name, this.now() + this.cooldownMs);
        attempts.push({
          provider: provider.name,
          reason: error instanceof ProviderError && error.status ? `HTTP ${error.status}` : transient ? "unavailable" : "failed",
        });
      }
    }
    throw new AllProvidersFailed(options.task, attempts);
  }
}
