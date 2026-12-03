import { postJson } from "@/lib/ai/providers/http";
import { ProviderError, type CompletionRequest, type Provider } from "@/lib/ai/types";

export interface GroqOptions {
  apiKey?: string;
  /** Verify the current model name in the Groq console before relying on the default. */
  model?: string;
  fetchImpl?: typeof fetch;
}

/** Text only. Groq's chat endpoint is OpenAI compatible. */
export class GroqProvider implements Provider {
  readonly name = "groq";
  readonly supportsFiles = false;
  private readonly apiKey?: string;
  private readonly model: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GroqOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.GROQ_API_KEY;
    this.model = options.model ?? process.env.GROQ_MODEL ?? "openai/gpt-oss-120b";
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  configured() {
    return Boolean(this.apiKey);
  }

  async complete(request: CompletionRequest): Promise<string> {
    const data = (await postJson(
      "https://api.groq.com/openai/v1/chat/completions",
      { authorization: `Bearer ${this.apiKey}` },
      {
        model: this.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.user },
        ],
      },
      request.timeoutMs,
      this.fetchImpl,
    )) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content ?? "";
    if (!text) throw new ProviderError("empty reply", false);
    return text;
  }
}
