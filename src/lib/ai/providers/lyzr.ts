import { randomUUID } from "node:crypto";

import { postJson } from "@/lib/ai/providers/http";
import { ProviderError, type CompletionRequest, type Provider } from "@/lib/ai/types";

export interface LyzrOptions {
  apiKey?: string;
  /** ID of a plain "answer with JSON only" agent created in Lyzr Studio. */
  agentId?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Text only. Calls a Lyzr Studio agent over REST: POST /v3/agent/{agent_id}/chat with an x-api-key header.
 * The agent in Studio must be a plain assistant with no tools or knowledge base, instructed to reply with JSON only,
 * because the instructions and the data arrive in the message. Each call uses a new session so nothing carries over.
 * The reply is untrusted text: the router still validates it against the task's schema.
 */
export class LyzrProvider implements Provider {
  readonly name = "lyzr";
  readonly supportsFiles = false;
  private readonly apiKey?: string;
  private readonly agentId?: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: LyzrOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.LYZR_API_KEY;
    this.agentId = options.agentId ?? process.env.LYZR_AGENT_ID;
    this.baseUrl = (options.baseUrl ?? process.env.LYZR_BASE_URL ?? "https://agent-prod.studio.lyzr.ai").replace(/\/+$/, "");
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  configured() {
    return Boolean(this.apiKey && this.agentId && /^[A-Za-z0-9_-]{6,64}$/.test(this.agentId));
  }

  async complete(request: CompletionRequest): Promise<string> {
    const data = (await postJson(
      `${this.baseUrl}/v3/agent/${encodeURIComponent(this.agentId ?? "")}/chat`,
      { "x-api-key": this.apiKey ?? "" },
      {
        user_id: "arth-service",
        agent_id: this.agentId,
        session_id: randomUUID(),
        message: `${request.system}\n\n${request.user}\n\nReply with a single JSON object and nothing else.`,
      },
      request.timeoutMs,
      this.fetchImpl,
    )) as { response?: unknown };
    const text = typeof data.response === "string" ? data.response : "";
    if (!text) throw new ProviderError("empty reply", false);
    return text;
  }
}
