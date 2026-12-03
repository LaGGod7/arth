import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { verifyMetaSignature, verifyTwilioSignature } from "@/lib/whatsapp/verify";

describe("webhook signatures", () => {
  it("accepts a valid Twilio signature and rejects a changed field", () => {
    const url = "https://example.test/api/webhooks/twilio-whatsapp";
    const fields = { From: "whatsapp:+919800000000", Body: "hello" };
    const signature = createHmac("sha1", "token").update(url + "BodyhelloFromwhatsapp:+919800000000").digest("base64");
    expect(verifyTwilioSignature(url, fields, signature, "token")).toBe(true);
    expect(verifyTwilioSignature(url, { ...fields, Body: "changed" }, signature, "token")).toBe(false);
    expect(verifyTwilioSignature(url, fields, null, "token")).toBe(false);
  });

  it("accepts a valid Meta signature and rejects a wrong secret", () => {
    const body = '{"entry":[]}';
    const header = "sha256=" + createHmac("sha256", "secret").update(body).digest("hex");
    expect(verifyMetaSignature(body, header, "secret")).toBe(true);
    expect(verifyMetaSignature(body, header, "other")).toBe(false);
    expect(verifyMetaSignature(body, "bad", "secret")).toBe(false);
  });
});
