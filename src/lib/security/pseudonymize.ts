/**
 * Before any text goes to an outside AI provider, names and identifiers are replaced. Payers become
 * "Payer 1", "Payer 2"; phone numbers, account numbers, UPI handles and emails are removed. The mapping
 * stays on our server for that request only.
 */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const UPI_HANDLE = /\b[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}\b/g;
const LONG_NUMBER = /\d[\d\s-]{7,}\d/g;

/** Removes identifiers from free text. Short amounts and dates survive. */
export function scrubIdentifiers(text: string): string {
  return text
    .replace(EMAIL, "[email]")
    .replace(UPI_HANDLE, "[upi-id]")
    .replace(LONG_NUMBER, (match) => (/^\d{4}-\d{2}-\d{2}$/.test(match) ? match : "[number]"));
}

export class Pseudonymizer {
  private readonly forward = new Map<string, string>();
  private readonly backward = new Map<string, string>();

  alias(name: string | null | undefined): string | null {
    if (!name) return null;
    const key = name.trim().toUpperCase();
    if (!key) return null;
    let alias = this.forward.get(key);
    if (!alias) {
      alias = `Payer ${this.forward.size + 1}`;
      this.forward.set(key, alias);
      this.backward.set(alias, key);
    }
    return alias;
  }

  /** Replaces every known name inside a narration with its alias, then scrubs identifiers. */
  clean(description: string, counterparty?: string | null): string {
    let text = description;
    const alias = this.alias(counterparty);
    if (counterparty && alias) text = text.split(new RegExp(counterparty.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")).join(alias);
    return scrubIdentifiers(text);
  }

  original(alias: string): string | undefined {
    return this.backward.get(alias);
  }
}
