import { z } from "zod";

export type CertificateKind = "income" | "caste";
export type ReviewFields = { name: string; value: string; expiry: string };

export function readFields(text: string, kind: CertificateKind): ReviewFields {
  const lines = text.normalize("NFC")
    .replace(/[०-९೦-೯]/gu, digit => String(digit.charCodeAt(0) - (digit >= "೦" ? 0xce6 : 0x966)))
    .split(/\r?\n/).map(line => line.trim());
  const match = (pattern: RegExp) => lines.map(line => line.match(pattern)?.[1]?.trim()).find(Boolean) ?? "";
  const name = match(/^(?:name(?: of (?:the )?(?:applicant|holder))?|applicant(?:'s)? name|holder|ಹೆಸರು|ಅರ್ಜಿದಾರರ ಹೆಸರು|नाम|आवेदक का नाम)(?:\s*[:\-–]\s*|\s+)(?!of\b)(.{1,150})$/iu);
  const category = match(/^(?:caste(?: category)?|category|community|ಜಾತಿ|ಪ್ರವರ್ಗ|जाति|श्रेणी|वर्ग)(?:\s*[:\-–]\s*|\s+)(?!\s*(?:certificate|ಪ್ರಮಾಣ|प्रमाण))(.{1,100})$/iu);
  const amount = match(/(?:annual (?:family )?income|yearly income|ವಾರ್ಷಿಕ (?:ಕುಟುಂಬದ )?ಆದಾಯ|वार्षिक आय)[^\d\n]{0,40}([\d,]+(?:\.\d{1,2})?)(?![\d,.])/iu);
  const expiry = match(/(?:valid (?:until|till|up to)|expiry date|ಮಾನ್ಯತೆ|वैधता)[^\d]{0,15}(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4})/iu);
  const parts = expiry.split(/[./-]/);
  if (parts[0].length !== 4) parts.reverse();
  const date = parts.map(part => part.padStart(2, "0")).join("-");
  return {
    name,
    value: kind === "income" ? amount.replaceAll(",", "") : category,
    expiry: z.iso.date().safeParse(date).success ? date : "",
  };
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
