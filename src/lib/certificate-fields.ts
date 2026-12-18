import { z } from "zod";

export type CertificateKind = "income" | "caste";
export type ReviewFields = { name: string; value: string; expiry: string };

// Match the holder before relationship markers so a parent's name is never appended.
const holderLabel = /^(?:name(?: of (?:the )?(?:applicant|holder|beneficiary))?|applicant(?:'s)? name|certificate holder|holder|(?:ಅರ್ಜಿದಾರರ?|ಫಲಾನುಭವಿಯ|ಅಭ್ಯರ್ಥಿಯ|ವಿದ್ಯಾರ್ಥಿಯ)?\s*(?:ಪೂರ್ಣ\s*)?ಹೆಸರು|(?:आवेदक|आवेदिका|अभ्यर्थी|लाभार्थी|प्रार्थी)(?:\s*का)?\s*नाम|नाम)(?=\s|[:|–-]|$)/iu;
const honorific = /^(?:sri|shri|smt|kumari|mr|mrs|ms|ಶ್ರೀಮತಿ|ಶ್ರೀ|ಕುಮಾರಿ|ಕುಮಾರ|श्रीमती|श्री|कुमारी|कु)(?:[.:\s/]+)/iu;
const relation = /(?:[,;|()]|\s+(?:[sdw]\s*[/.]\s*o\b|son of|daughter of|wife of|resident of|aged?\b|ಬಿನ್|ಬಿನ|ತಂದೆ|ಗಂಡ|ವಯಸ್ಸು|ವಿಳಾಸ|ಇವರು|ರವರು|ಪುತ್ರ|ಮಗಳು|ಮಗ |ನಿವಾಸಿ|पुत्र|पुत्री|पत्नी|पिता|पति|निवासी|उम्र|का पता|की वार्षिक|का वार्षिक|वार्षिक आय|annual income|category\b|caste\b))/iu;

function holderName(lines: string[]) {
  for (const [i, line] of lines.entries()) {
    const label = line.match(holderLabel);
    const body = label ? line.slice(label[0].length) :
      line.replace(/^.*?(?:this is to certify that|प्रमाणित किया जाता है कि|प्रमाणित किया जाता है की|ಇದು ದೃಢೀಕರಿಸುವುದೇನೆಂದರೆ)\s*/iu, "");
    const rest = body.replace(/^[\s:|–-]+/u, "");
    if (!label && !honorific.test(rest)) continue;
    const candidate = (rest || lines[i + 1] || "").replace(honorific, "").split(relation)[0].trim();
    if (/[a-z]/i.test(candidate) && /[\u0900-\u097f\u0c80-\u0cff]/u.test(candidate)) continue;
    if (/^(?:of\b|father|mother|ತಂದೆ|ತಾಯಿ|पिता|माता|आय|नाम|ವಾರ್ಷಿಕ|income\b|category\b|valid\b|date\b|तहसीलदार|ತಹಶೀಲ್ದಾರ್)/iu.test(candidate)) continue;
    if (/^[\p{L}][\p{L}\p{M} .’'-]{1,149}$/u.test(candidate) && candidate.split(" ").length <= 8) return candidate;
  }
  return "";
}

const expiryLabel = /(?:valid\s*(?:until|till|up\s*to|through)|expiry date|date of expiry|मान्य तिथि|वैधता(?: की अंतिम तिथि)?|समाप्ति तिथि|ಮಾನ್ಯತೆ(?:ಯ ಕೊನೆಯ ದಿನಾಂಕ)?|ಅವಧಿ ಮುಕ್ತಾಯ|ಕೊನೆಯ ದಿನಾಂಕ)/iu;
const printedDate = /(?:^|[^\d])(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})(?!\d)/u;

function expiryDate(lines: string[]) {
  for (const line of lines) {
    const label = line.match(expiryLabel);
    const after = label ? line.slice(label.index! + label[0].length) : "";
    const before = line.match(/(\d{1,2}[-/.]\d{1,2}[-/.]\d{4})\s*(?:ರವರೆಗೆ|ರ ವರೆಗೆ|तक वैध|तक मान्य)/u);
    const date = before?.[1] ?? (/^[\s:–-]*\d/.test(after) ? after.match(printedDate)?.[1] : undefined);
    if (!date) continue;
    const parts = date.split(/[./-]/);
    if (parts[0].length !== 4) parts.reverse();
    const parsed = z.iso.date().safeParse(parts.map(p => p.padStart(2, "0")).join("-"));
    if (parsed.success && /^(19|20|21)/.test(parsed.data)) return parsed.data;
  }
  return "";
}

export function readFields(text: string, kind: CertificateKind): ReviewFields {
  const lines = text.normalize("NFC").replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[०-९೦-೯]/gu, digit => String(digit.charCodeAt(0) - (digit >= "೦" ? 0xce6 : 0x966)))
    .split(/\r?\n/).map(line => line.trim().replace(/\s+/g, " ").replace(/^(?:\d{1,2}[.)](?!\d)|[|•])\s*/, "")).filter(Boolean);
  const joined = lines.map((line, i) => /[:–-]$/.test(line) || expiryLabel.test(line) && !/\d/.test(line)
    ? line + " " + (lines[i + 1] ?? "") : line);
  const match = (pattern: RegExp) => joined.map(line => line.match(pattern)?.[1]?.trim()).find(Boolean) ?? "";
  const category = match(/^(?:caste(?: category)?|category|community|ಜಾತಿ(?:ಯ ಹೆಸರು)?|ಪ್ರವರ್ಗ|जाति(?: का नाम)?|श्रेणी|वर्ग)(?:\s*[:\-–]\s*|\s+)(?!\s*(?:certificate|ಪ್ರಮಾಣ|प्रमाण))(.{1,100})$/iu);
  const amount = match(/(?:annual (?:family )?income|yearly income|ವಾರ್ಷಿಕ\s*(?:ಕುಟುಂಬದ\s*)?(?:ಆದಾಯ|ವರಮಾನ)|वार्षिक\s*(?:पारिवारिक\s*)?आय|सालाना आय)[^\d\n]{0,40}(\d+(?:,\s*\d{2,3})*(?:\.\d{1,2})?)(?![\d,.])/iu);
  return { name: holderName(lines), value: kind === "income" ? amount.replace(/[,\s]/g, "") : category, expiry: expiryDate(joined) };
}

const field = z.string().trim().min(1).max(200);
export function reviewedFields(kind: CertificateKind, fields: ReviewFields) {
  const amount = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/).transform(Number);
  const parsed = z.object({
    name: field,
    value: kind === "income" ? amount : field,
    expiry: z.union([z.literal(""), z.iso.date()]),
  }).safeParse(fields);
  if (!parsed.success) return null;
  const { name, value, expiry } = parsed.data;
  return {
    doc_type: kind,
    extracted_fields: {
      name, valid_until: expiry || null,
      category: typeof value === "string" ? value : null,
      annual_income: typeof value === "number" ? value : null,
    },
    income_verified: false,
    raw_confidence: null,
  };
}
