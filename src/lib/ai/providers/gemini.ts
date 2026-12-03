import { postJson } from "@/lib/ai/providers/http";
import { ProviderError, type CompletionRequest, type Provider } from "@/lib/ai/types";

export interface GeminiOptions {
  apiKey?: string;
  /** Verify the current model name in Google AI Studio before relying on the default. */
  model?: string;
  fetchImpl?: typeof fetch;
}

export class GeminiProvider implements Provider {
  readonly name = "gemini";
  readonly supportsFiles = true;
  private readonly apiKey?: string;
  private readonly model: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GeminiOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
    this.model = options.model ?? process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  configured() {
    return Boolean(this.apiKey);
  }

  async complete(request: CompletionRequest): Promise<string> {
    const parts: unknown[] = [{ text: request.user }];
    if (request.file) parts.push({ inlineData: { mimeType: request.file.mimeType, data: request.file.base64 } });
    const data = (await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`,
      { "x-goog-api-key": this.apiKey ?? "" },
      {
        systemInstruction: { parts: [{ text: request.system }] },
        contents: [{ role: "user", parts }],
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
      },
      request.timeoutMs,
      this.fetchImpl,
    )) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text) throw new ProviderError("empty reply", false);
    return text;
  }
}
