import { ProviderError } from "@/lib/ai/types";

/** POST JSON with a timeout; maps failures to ProviderError without echoing bodies. */
export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) {
      const transient = response.status === 429 || response.status >= 500 || response.status === 401 || response.status === 403;
      throw new ProviderError(`HTTP ${response.status}`, transient, response.status);
    }
    return await response.json();
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError(controller.signal.aborted ? "timeout" : "network error", true);
  } finally {
    clearTimeout(timer);
  }
}
