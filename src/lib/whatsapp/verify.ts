import { createHmac, timingSafeEqual } from "node:crypto";

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Twilio signs the full URL plus every POST field, sorted by name (HMAC-SHA1, base64). */
export function verifyTwilioSignature(url: string, fields: Record<string, string>, signature: string | null, authToken: string) {
  if (!signature) return false;
  const payload = url + Object.keys(fields).sort().map((key) => key + fields[key]).join("");
  const expected = createHmac("sha1", authToken).update(payload).digest("base64");
  return safeEqual(expected, signature);
}

/** Meta signs the raw request body (HMAC-SHA256, hex) in X-Hub-Signature-256. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string) {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  return safeEqual(expected, header.slice("sha256=".length));
}

/**
 * Webhooks must be signed in production. Without a configured secret they are
 * refused there, and accepted only in development and tests.
 */
export function signatureRequired(secret: string | undefined) {
  return Boolean(secret) || process.env.NODE_ENV === "production";
}
