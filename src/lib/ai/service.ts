import "server-only";

import {
  extractApplicantIntentRequestSchema,
  normalizeApplicantIntent,
  ocrDocumentTypeSchema,
  recommendationRequestSchema,
  recommendationResponseSchema,
  schemeChatRequestSchema,
  schemeChatResponseSchema,
  simplifyTermRequestSchema,
  simplifyTermResponseSchema,
} from "@/lib/ai-service/contracts";
import { AiServiceError } from "@/lib/ai-service/client";
import type { AiService, OcrCertificateRequest } from "@/lib/ai-service/types";
import type { AiRouter } from "@/lib/ai/router";
import {
  PROMPT_VERSION,
  checkExplanation,
  checkStatement,
  explainSchema,
  explainSystem,
  intentSchema,
  intentSystem,
  statementSchema,
  statementSystem,
  type StatementExtraction,
} from "@/lib/ai/tasks";
import { AllProvidersFailed } from "@/lib/ai/types";

const GROUNDING =
  "Answer only about Indian government credit schemes for small businesses (MUDRA, PMEGP, CGTMSE, Stand-Up India, PM SVANidhi and similar). " +
  "If you are not sure, say so and tell the person to check the scheme's official page. Never promise approval.";

function wrap(error: unknown): never {
  if (error instanceof AllProvidersFailed) throw new AiServiceError("No AI provider is available right now", "NETWORK");
  throw error;
}

/** AiService backed by the provider router. Eligibility is never decided here. */
export class ProviderAiService implements AiService {
  constructor(private readonly router: AiRouter) {}

  async health() {
    const providers = this.router.availableProviders();
    const ready = providers.filter((p) => p.configured && !p.coolingDown).map((p) => p.name);
    return { status: ready.length ? `ok: ${ready.join(", ")}` : "no provider ready" };
  }

  async simplifyTerm(input: Parameters<AiService["simplifyTerm"]>[0]) {
    const request = simplifyTermRequestSchema.parse(input);
    try {
      const { value } = await this.router.run({
        task: "simplify-term",
        promptVersion: PROMPT_VERSION,
        system: `Explain a banking or scheme term in plain words for a small shop owner, in language code "${request.language}". ${GROUNDING} Return {"explanation": string}. Reply with one JSON object only.`,
        user: request.term,
        schema: simplifyTermResponseSchema,
      });
      return value;
    } catch (error) {
      return wrap(error);
    }
  }

  async chat(input: Parameters<AiService["chat"]>[0]) {
    const request = schemeChatRequestSchema.parse(input);
    const history = request.history.map((h) => `${h.role}: ${h.parts}`).join("\n");
    try {
      const { value } = await this.router.run({
        task: "scheme-chat",
        promptVersion: PROMPT_VERSION,
        system: `${GROUNDING} Reply in the user's language (hint: "${request.language}"). Return {"response": string, "suggested_questions": string[] (2 or 3)}. Reply with one JSON object only.`,
        user: (history ? `Conversation so far:\n${history}\n\n` : "") + `Question: ${request.message}`,
        schema: schemeChatResponseSchema,
      });
      return value;
    } catch (error) {
      return wrap(error);
    }
  }

  async extractApplicantIntent(input: Parameters<AiService["extractApplicantIntent"]>[0]) {
    const request = extractApplicantIntentRequestSchema.parse(input);
    try {
      const { value } = await this.router.run({
        task: "extract-intent",
        promptVersion: PROMPT_VERSION,
        system: intentSystem,
        user: `Language hint: ${request.language}\nRequest: ${request.transcript}`,
        schema: intentSchema,
      });
      return normalizeApplicantIntent({ ...value, gender: "" });
    } catch (error) {
      return wrap(error);
    }
  }

  async explainRecommendation(input: Parameters<AiService["explainRecommendation"]>[0]) {
    const request = recommendationRequestSchema.parse(input);
    const allowed = request.candidate_schemes.flatMap((c) => [c.max_coverage_pct, c.interest_rate, c.eligibility_score]);
    allowed.push(request.applicant.requested_amount, request.applicant.annual_income);
    try {
      const { value } = await this.router.run({
        task: "explain-recommendation",
        promptVersion: PROMPT_VERSION,
        system: `${GROUNDING} You are given schemes that rules already found eligible. Explain in language code "${request.language}" why the top one fits. Use only the figures given. Return {"top_scheme": string, "explanation": string, "runner_up_note": string}. Reply with one JSON object only.`,
        user: JSON.stringify({ applicant: request.applicant, candidate_schemes: request.candidate_schemes }),
        schema: recommendationResponseSchema,
        validate: (v) =>
          unmatchedFromTexts([v.explanation, v.runner_up_note], allowed) ??
          (request.candidate_schemes.some((c) => c.scheme_name === v.top_scheme) ? null : "unknown scheme named"),
      });
      return value;
    } catch (error) {
      return wrap(error);
    }
  }

  async ocrCertificate(_input: OcrCertificateRequest): Promise<never> {
    // Caste and income certificates are not part of Arth's flow.
    ocrDocumentTypeSchema.parse(_input.docType);
    throw new AiServiceError("Certificate OCR is not supported", "INVALID_REQUEST");
  }

  /** Rows are returned for the owner to review; they are not saved here. */
  async extractStatement(file: { mimeType: string; base64: string }): Promise<{ data: StatementExtraction; provider: string }> {
    try {
      const { value, provider } = await this.router.run({
        task: "extract-statement",
        promptVersion: PROMPT_VERSION,
        system: statementSystem,
        user: "Extract every transaction from the attached statement.",
        file,
        schema: statementSchema,
        validate: checkStatement,
      });
      return { data: value, provider };
    } catch (error) {
      return wrap(error);
    }
  }

  /** Words computed facts. Every figure in the text is checked against `facts`. */
  async explainFacts(facts: Record<string, number | string>, language = "en"): Promise<string> {
    const allowed = Object.values(facts).flatMap((v) => (typeof v === "number" ? [v] : []));
    try {
      const { value } = await this.router.run({
        task: "explain-facts",
        promptVersion: PROMPT_VERSION,
        system: explainSystem(language),
        user: JSON.stringify(facts),
        schema: explainSchema,
        validate: checkExplanation(allowed),
      });
      return value.text;
    } catch (error) {
      return wrap(error);
    }
  }
}

import { unmatchedNumber } from "@/lib/ai/verify-numbers";
function unmatchedFromTexts(texts: string[], allowed: number[]) {
  for (const text of texts) {
    const problem = unmatchedNumber(text, allowed);
    if (problem) return problem;
  }
  return null;
}
