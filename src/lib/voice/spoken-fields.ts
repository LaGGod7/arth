/**
 * Fixed rules that read what a person said about themselves: age, gender, and whether the business is new.
 * AI never decides these. Gender is only taken when the person says it about themselves, it is only a
 * suggestion, and the form still asks the person to confirm it. Numbers written in Devanagari or Kannada
 * digits are converted first. Works on English, Hindi, Marathi and Kannada wording.
 */
export type SpokenGender = "FEMALE" | "MALE" | "TRANSGENDER" | "NON_BINARY";

export interface SpokenFields {
  age: number | null;
  gender: SpokenGender | null;
  isNewVenture: boolean | null;
}

const DIGIT_SETS = ["०१२३४५६७८९", "೦೧೨೩೪೫೬೭೮೯"];

export function normalizeDigits(text: string): string {
  let out = text;
  for (const set of DIGIT_SETS) {
    [...set].forEach((digit, value) => {
      out = out.replaceAll(digit, String(value));
    });
  }
  return out;
}

// Each pattern captures the age in group 1. Plain "10 years" is not an age (it is usually how long a shop has run).
const AGE_PATTERNS: readonly RegExp[] = [
  /\b(?:i am|i'm|im|my age is|age is|age|aged)\s*:?\s*(\d{2,3})\b(?!\s*(?:lakhs?|lacs?|thousand|k\b|rupees?|rs\b|%))(?![.,]\d)/gi,
  /\b(\d{2,3})[\s-]*(?:years?|yrs?)[\s-]*(?:old|of age)\b/gi,
  /(?:उम्र|आयु|वय)\s*(?:है|हैं)?\s*:?\s*(\d{2,3})/g,
  /(\d{2,3})\s*(?:साल|वर्ष|बरस)\s*(?:का|की|के|उम्र|हूँ|हूं)/g,
  /(\d{2,3})\s*वर्षांचा|(\d{2,3})\s*वर्षांची/g,
  /(?:ವಯಸ್ಸು|ವಯಸ್ಸ)\s*:?\s*(\d{2,3})/g,
  /(\d{2,3})\s*(?:ವರ್ಷದ|ವರ್ಷ ವಯಸ್ಸ)/g,
];

function inAgeRange(value: number): boolean {
  return Number.isInteger(value) && value >= 18 && value <= 100;
}

export function extractAge(transcript: string): number | null {
  const text = normalizeDigits(transcript);
  for (const pattern of AGE_PATTERNS) {
    for (const match of text.matchAll(new RegExp(pattern.source, pattern.flags))) {
      const value = Number(match[1] ?? match[2]);
      if (inAgeRange(value)) return value;
    }
  }
  return null;
}

/** The text with spoken ages taken out, so a number like "35" is never mistaken for a loan amount. */
export function removeAgePhrases(transcript: string): string {
  let text = normalizeDigits(transcript);
  for (const pattern of AGE_PATTERNS) {
    text = text.replace(new RegExp(pattern.source, pattern.flags), (whole, a, b) => (inAgeRange(Number(a ?? b)) ? " " : whole));
  }
  return text;
}

export function extractGender(transcript: string): SpokenGender | null {
  const text = transcript.toLowerCase();
  if (/transgender|ट्रांसजेंडर|ತೃತೀಯ/.test(text)) return "TRANSGENDER";
  if (/non[- ]?binary/.test(text)) return "NON_BINARY";
  if (/\b(?:woman|women|female|lady|girl|mahila)\b|महिला|स्त्री|औरत|ಮಹಿಳ|ಹೆಣ್ಣು|ಸ್ತ್ರೀ/.test(text)) return "FEMALE";
  if (/\bi(?:'m| am)\b[^.!?\n]{0,30}\b(?:man|male|gentleman|boy)\b|\bmale\b|\bpurush\b|पुरुष|आदमी|ಪುರುಷ|ಗಂಡು/.test(text)) return "MALE";
  return null;
}

const NEW_BUSINESS =
  /\b(?:new|starting|start|begin|beginning|first)\b[^.!?\n]{0,25}\b(?:business|shop|venture|enterprise|store|stall|startup)\b|\b(?:planning to start|want to start|about to start|going to start)\b|नया\s*(?:व्यवसाय|काम|धंधा|दुकान|कारोबार)|नई\s*दुकान|शुरू करना|ಹೊಸ\s*(?:ವ್ಯಾಪಾರ|ವ್ಯವಹಾರ|ಅಂಗಡಿ|ಉದ್ಯಮ)|ಪ್ರಾರಂಭಿಸ/i;
const RUNNING_BUSINESS =
  /\b(?:already|currently|existing)\b|\b(?:running|run it|have been running|has been running)\s+(?:for|since)\b|\bsince\s+(?:\d|last|the)|\bfor\s+(?:the\s+(?:last|past)\s+)?\d+\s+(?:years?|months?)\b|चल रहा|पहले से|ಈಗಾಗಲೇ|ನಡೆಸುತ್ತಿ/i;

export function extractNewVenture(transcript: string): boolean | null {
  const isNew = NEW_BUSINESS.test(transcript);
  const isRunning = RUNNING_BUSINESS.test(transcript);
  if (isNew === isRunning) return null;
  return isNew;
}

export function extractSpokenFields(transcript: string): SpokenFields {
  return { age: extractAge(transcript), gender: extractGender(transcript), isNewVenture: extractNewVenture(transcript) };
}
