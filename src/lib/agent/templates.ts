/**
 * Reminder wording. Fixed templates only: no AI-written text is ever sent to an owner.
 * The only values that can appear are a shop name, a lender name, a date and a number,
 * all cleaned by `clean` first.
 */
export type AgentActionKind = "STATEMENT_STALE" | "STATEMENT_SHORT" | "CONSENT_EXPIRING";
export type ReminderLanguage = "en" | "hi" | "kn";

export interface TemplateValues {
  shop: string;
  /** ISO date, YYYY-MM-DD. */
  date?: string;
  months?: number;
  recipient?: string;
}

/** Keeps letters, numbers and common punctuation; drops control and markup characters; caps the length. */
export function clean(value: string, max = 60): string {
  return value.replace(/[^\p{L}\p{N}\p{M} .,&'()-]/gu, "").replace(/\s+/g, " ").trim().slice(0, max);
}

const TEMPLATES: Record<AgentActionKind, Record<ReminderLanguage, (v: Required<TemplateValues>) => string>> = {
  STATEMENT_STALE: {
    en: (v) => `Hello from Arth. Your latest statement for ${v.shop} ends on ${v.date}. Please upload a recent one so your numbers stay up to date.`,
    hi: (v) => `Arth की ओर से नमस्ते। ${v.shop} का आपका आखिरी स्टेटमेंट ${v.date} तक का है। अपने आंकड़े ताज़ा रखने के लिए कृपया नया स्टेटमेंट अपलोड करें।`,
    kn: (v) => `Arth ಕಡೆಯಿಂದ ನಮಸ್ಕಾರ. ${v.shop} ನ ನಿಮ್ಮ ಕೊನೆಯ ಸ್ಟೇಟ್‌ಮೆಂಟ್ ${v.date} ವರೆಗೆ ಇದೆ. ನಿಮ್ಮ ಲೆಕ್ಕಗಳು ಹೊಸದಾಗಿರಲು ದಯವಿಟ್ಟು ಇತ್ತೀಚಿನ ಸ್ಟೇಟ್‌ಮೆಂಟ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`,
  },
  STATEMENT_SHORT: {
    en: (v) => `Hello from Arth. We have ${v.months} months of data for ${v.shop}. Six months gives a clearer picture for a lender. Please add earlier statements.`,
    hi: (v) => `Arth की ओर से नमस्ते। ${v.shop} के लिए हमारे पास ${v.months} महीने का डेटा है। बैंक के लिए छह महीने से तस्वीर साफ़ होती है। कृपया पुराने स्टेटमेंट भी जोड़ें।`,
    kn: (v) => `Arth ಕಡೆಯಿಂದ ನಮಸ್ಕಾರ. ${v.shop} ಗೆ ನಮ್ಮ ಬಳಿ ${v.months} ತಿಂಗಳ ಮಾಹಿತಿ ಇದೆ. ಬ್ಯಾಂಕ್‌ಗೆ ಆರು ತಿಂಗಳ ಮಾಹಿತಿ ಸ್ಪಷ್ಟ ಚಿತ್ರ ನೀಡುತ್ತದೆ. ದಯವಿಟ್ಟು ಹಳೆಯ ಸ್ಟೇಟ್‌ಮೆಂಟ್‌ಗಳನ್ನೂ ಸೇರಿಸಿ.`,
  },
  CONSENT_EXPIRING: {
    en: (v) => `Hello from Arth. Your permission for ${v.recipient} to see the summary of ${v.shop} ends on ${v.date}. Open Arth if you want to renew it.`,
    hi: (v) => `Arth की ओर से नमस्ते। ${v.recipient} को ${v.shop} का सारांश देखने की आपकी अनुमति ${v.date} को खत्म हो रही है। नवीनीकरण के लिए Arth खोलें।`,
    kn: (v) => `Arth ಕಡೆಯಿಂದ ನಮಸ್ಕಾರ. ${v.recipient} ಅವರು ${v.shop} ನ ಸಾರಾಂಶ ನೋಡಲು ನೀವು ನೀಡಿದ ಅನುಮತಿ ${v.date} ರಂದು ಮುಗಿಯುತ್ತದೆ. ನವೀಕರಿಸಲು Arth ತೆರೆಯಿರಿ.`,
  },
};

export function renderMessage(kind: AgentActionKind, language: ReminderLanguage, values: TemplateValues): string {
  const safe: Required<TemplateValues> = {
    shop: clean(values.shop) || "your shop",
    date: /^\d{4}-\d{2}-\d{2}$/.test(values.date ?? "") ? (values.date as string) : "",
    months: Number.isFinite(values.months) ? Math.max(0, Math.min(99, Math.trunc(values.months as number))) : 0,
    recipient: clean(values.recipient ?? "") || "your lender",
  };
  return TEMPLATES[kind][language](safe);
}
