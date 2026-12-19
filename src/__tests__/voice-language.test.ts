import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";
import { voiceMessages } from "@/lib/i18n-voice";
import { SPOKEN_FIELDS } from "@/lib/voice/field-list";

describe("voice form language", () => {
  it.each(["hi", "kn"] as const)("translates all prompts and examples in %s", locale => {
    const script = locale === "hi" ? /\p{Script=Devanagari}/u : /\p{Script=Kannada}/u;
    const prompts = SPOKEN_FIELDS.flatMap(field => [field.label, field.say]);
    for (const text of [...prompts, ...Object.keys(voiceMessages)]) {
      expect(translate(locale, text), text).toMatch(script);
      expect(translate("en", text)).toBe(text);
    }
  });
});
