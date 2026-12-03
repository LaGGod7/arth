/**
 * Checks that every figure in a model-written sentence comes from the facts we
 * computed. Small whole numbers (0 to 12, such as month counts) are ignored.
 * Returns a short reason when a figure cannot be traced, otherwise null.
 */
export function unmatchedNumber(text: string, allowed: number[]): string | null {
  const found = text.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  for (const token of found) {
    const value = Number(token.replaceAll(",", ""));
    if (!Number.isFinite(value)) continue;
    if (Number.isInteger(value) && value >= 0 && value <= 12) continue;
    const ok = allowed.some((target) => {
      const tolerance = Math.max(1, Math.abs(target) * 0.005);
      return Math.abs(value - target) <= tolerance || Math.abs(value - Math.round(target)) <= 1;
    });
    if (!ok) return `figure ${token} is not in the computed facts`;
  }
  return null;
}
