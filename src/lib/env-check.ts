export interface EnvProblem { level: "error" | "warn"; name: string; message: string }

/** Pure check of a deployment's environment. Names and reasons only; never prints a value. */
export function checkEnv(env: Record<string, string | undefined>): EnvProblem[] {
  const out: EnvProblem[] = [];
  const has = (k: string) => Boolean(env[k]?.trim());
  const need = (k: string, why: string) => { if (!has(k)) out.push({ level: "error", name: k, message: why }); };
  need("DATABASE_URL", "pooled Postgres connection string");
  need("DIRECT_URL", "direct connection used by prisma migrate");
  if (!has("AUTH_SECRET") || /replace-with/i.test(env.AUTH_SECRET ?? "") || (env.AUTH_SECRET ?? "").length < 32) out.push({ level: "error", name: "AUTH_SECRET", message: "set a random value of at least 32 characters (npx auth secret)" });
  if (!has("APP_BASE_URL") || !/^https:\/\//.test(env.APP_BASE_URL ?? "")) out.push({ level: "error", name: "APP_BASE_URL", message: "must be the public https URL, no trailing slash" });
  else if ((env.APP_BASE_URL ?? "").endsWith("/")) out.push({ level: "error", name: "APP_BASE_URL", message: "remove the trailing slash" });
  if (!has("CRON_SECRET") || (env.CRON_SECRET ?? "").length < 16) out.push({ level: "error", name: "CRON_SECRET", message: "at least 16 random characters; the retention job refuses to run without it" });
  for (const k of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) need(k, "needed for document uploads");
  if (env.AI_SERVICE_MODE === "providers" && !has("GEMINI_API_KEY") && !has("GROQ_API_KEY")) out.push({ level: "error", name: "GEMINI_API_KEY", message: "AI_SERVICE_MODE=providers needs at least one provider key" });
  if (!env.AI_SERVICE_MODE || env.AI_SERVICE_MODE === "mock") out.push({ level: "warn", name: "AI_SERVICE_MODE", message: "mock mode returns canned answers; use providers for a real demo" });
  if (env.ENABLE_WHATSAPP_SIMULATOR === "true") out.push({ level: "warn", name: "ENABLE_WHATSAPP_SIMULATOR", message: "the simulator is a test tool; fine for a demo, turn off for real use" });
  if (env.CSP_REPORT_ONLY === "true") out.push({ level: "warn", name: "CSP_REPORT_ONLY", message: "the Content-Security-Policy is not being enforced" });
  const metaOrTwilio = has("WHATSAPP_APP_SECRET") || has("TWILIO_AUTH_TOKEN");
  if (!metaOrTwilio) out.push({ level: "warn", name: "WHATSAPP_APP_SECRET", message: "no WhatsApp provider secret set; WhatsApp webhooks will be rejected in production" });
  if (/localhost|127\.0\.0\.1/.test(env.DATABASE_URL ?? "")) out.push({ level: "warn", name: "DATABASE_URL", message: "points at a local database" });
  return out;
}
