import { describe, expect, it } from "vitest";

import { MockAiService } from "@/lib/ai-service/mock";
import { spokenCoverage } from "@/lib/voice/coverage";
import { extractSpokenFields } from "@/lib/voice/spoken-fields";

describe("spoken fields", () => {
  it("reads age, gender and running business from English", () => {
    const f = extractSpokenFields("I am a 35 year old woman. I run a tailoring shop and it is already running.");
    expect(f).toEqual({ age: 35, gender: "FEMALE", isNewVenture: false });
  });

  it("reads 'I am 42' and a new business", () => {
    const f = extractSpokenFields("I am 42, a man, and I want to start a new business.");
    expect(f.age).toBe(42);
    expect(f.gender).toBe("MALE");
    expect(f.isNewVenture).toBe(true);
  });

  it("reads Hindi and Kannada, including native digits", () => {
    expect(extractSpokenFields("मैं ३५ साल की महिला हूँ").age).toBe(35);
    expect(extractSpokenFields("मैं 35 साल की महिला हूँ").gender).toBe("FEMALE");
    expect(extractSpokenFields("ನನಗೆ ವಯಸ್ಸು 40, ನಾನು ಮಹಿಳೆ").age).toBe(40);
  });

  it("does not take a loan amount or a business age as the person's age", () => {
    expect(extractSpokenFields("I need a loan of 50000 rupees").age).toBeNull();
    expect(extractSpokenFields("I have run my shop for 10 years").age).toBeNull();
    expect(extractSpokenFields("I am 15 years old").age).toBeNull();
  });

  it("does not guess gender from a trade word", () => {
    expect(extractSpokenFields("I run a workman's carpentry shop").gender).toBeNull();
  });

  it("keeps a spoken age out of the loan amount", async () => {
    const result = await new MockAiService().extractApplicantIntent({
      transcript: "I am a woman, 35 years old, I need a loan of 1.5 lakh for a tailoring shop",
      language: "en",
    });
    expect(result.requested_amount).toBe(150000);
    expect(result.suggested_gender).toBe("FEMALE");
  });

  it("ticks only what was said", () => {
    const c = spokenCoverage("I am a woman, 35 years old, I run a tailoring shop and need 1.5 lakh");
    expect(c).toMatchObject({ trade: true, age: true, gender: true, amount: true, income: false, newVenture: false });
    expect(spokenCoverage("")).toMatchObject({ age: false, gender: false });
  });
});
