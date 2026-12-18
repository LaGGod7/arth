import type { z } from "zod";

export interface FileInput {
  mimeType: string;
  /** Base64 without a data: prefix. */
  base64: string;
}

export interface CompletionRequest {
  system: string;
  user: string;
  file?: FileInput;
  timeoutMs: number;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    /** Rate limits, outages, timeouts and network errors put a provider on cooldown. */
    public readonly transient: boolean,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface Provider {
  readonly name: string;
  readonly supportsFiles: boolean;
  configured(): boolean;
  /** Returns the raw text of the model's reply, expected to be JSON. */
  complete(request: CompletionRequest): Promise<string>;
}

export interface AiCache {
  get(key: string): Promise<unknown | undefined>;
  set(key: string, task: string, provider: string, value: unknown): Promise<void>;
}

export interface RunOptions<T> {
  /** Restrict sensitive requests to one provider and bypass all shared caches. */
  privateProvider?: string;
  timeoutMs?: number;
  task: string;
  /** Bump when a prompt changes so cached answers are not reused. */
  promptVersion: string;
  system: string;
  user: string;
  file?: FileInput;
  schema: z.ZodType<T>;
  /** Return a short reason when a schema-valid answer is still unacceptable. */
  validate?: (value: T) => string | null;
}

export interface RunResult<T> {
  value: T;
  provider: string;
  cached: boolean;
}

export class AllProvidersFailed extends Error {
  constructor(
    public readonly task: string,
    public readonly attempts: { provider: string; reason: string }[],
  ) {
    super(
      attempts.length
        ? `No AI provider could complete "${task}": ` + attempts.map((a) => `${a.provider} (${a.reason})`).join(", ")
        : `No AI provider is configured for "${task}"`,
    );
    this.name = "AllProvidersFailed";
  }
}
