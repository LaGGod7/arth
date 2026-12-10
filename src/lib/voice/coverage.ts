import { detectTrade, extractAmount, extractIncome } from "@/lib/ai-service/mock";
import { EMPTY_COVERAGE, type FieldCoverage } from "@/lib/voice/field-list";
import { extractSpokenFields, type SpokenFields } from "@/lib/voice/spoken-fields";

const CATEGORY_WORDS = /manufactur|production|workshop|\bservices?\b|trading|retail|wholesale|vendor|उत्पादन|सेवा|कारखाना|व्यापार|ವ್ಯಾಪಾರ|ಸೇವೆ|ಉತ್ಪಾದನೆ/i;

/** Which of the form's facts a transcript already covers. Fixed rules only, so it is instant and repeatable. */
export function spokenCoverage(transcript: string): FieldCoverage {
  if (!transcript.trim()) return { ...EMPTY_COVERAGE };
  const fields = extractSpokenFields(transcript);
  const trade = detectTrade(transcript);
  return {
    trade: trade !== "",
    category: trade !== "" || CATEGORY_WORDS.test(transcript),
    age: fields.age !== null,
    gender: fields.gender !== null,
    amount: extractAmount(transcript) >= 1000,
    income: extractIncome(transcript) >= 1000,
    newVenture: fields.isNewVenture !== null,
  };
}

export type { SpokenFields };
