import { describe, expect, it } from "vitest";

import { checkEnv } from "@/lib/env-check";

const good = {
  DATABASE_URL: "postgresql://u:p@host-pooler.neon.tech/db", DIRECT_URL: "postgresql://u:p@host.neon.tech/db",
  AUTH_SECRET: "x".repeat(40), APP_BASE_URL: "https://arth.example.app", CRON_SECRET: "y".repeat(24),
  CLOUDINARY_CLOUD_NAME: "c", CLOUDINARY_API_KEY: "k", CLOUDINARY_API_SECRET: "s",
  AI_SERVICE_MODE: "providers", GEMINI_API_KEY: "g", WHATSAPP_APP_SECRET: "w",
};
const errors = (e: Record<string, string | undefined>) => checkEnv(e).filter((p) => p.level === "error").map((p) => p.name);

describe("checkEnv", () => {
  it("passes a complete setup", () => expect(checkEnv(good)).toEqual([]));
  it("flags missing and placeholder secrets", () => {
    expect(errors({})).toEqual(expect.arrayContaining(["DATABASE_URL", "DIRECT_URL", "AUTH_SECRET", "APP_BASE_URL", "CRON_SECRET"]));
    expect(errors({ ...good, AUTH_SECRET: "replace-with-a-random-secret" })).toContain("AUTH_SECRET");
    expect(errors({ ...good, CRON_SECRET: "short" })).toContain("CRON_SECRET");
  });
  it("requires an https base URL without a trailing slash", () => {
    expect(errors({ ...good, APP_BASE_URL: "http://localhost:3000" })).toContain("APP_BASE_URL");
    expect(errors({ ...good, APP_BASE_URL: "https://arth.example.app/" })).toContain("APP_BASE_URL");
  });
  it("requires a provider key in providers mode", () => expect(errors({ ...good, GEMINI_API_KEY: undefined })).toContain("GEMINI_API_KEY"));
  it("warns without failing, and never echoes values", () => {
    const p = checkEnv({ ...good, AI_SERVICE_MODE: "mock", CSP_REPORT_ONLY: "true" });
    expect(p.every((x) => x.level === "warn")).toBe(true);
    expect(JSON.stringify(checkEnv(good))).not.toContain("xxxx");
  });
});
