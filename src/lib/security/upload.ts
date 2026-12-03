/**
 * Checks an uploaded statement by what the bytes are, not by what the browser says. The file name is never
 * used as a path; only a cleaned copy is kept for display.
 */
export type StatementKind = "csv" | "pdf" | "image";

export const MAX_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_BINARY_BYTES = 6 * 1024 * 1024; // under the 8 MB server-action body limit, with room for form overhead

export type UploadCheck =
  | { ok: true; kind: StatementKind; mimeType: string; displayName: string }
  | { ok: false; reason: string };

const CSV_TYPES = new Set(["", "text/csv", "text/plain", "application/csv", "application/vnd.ms-excel", "application/octet-stream"]);

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((value, index) => bytes[index] === value);
}

export function cleanDisplayName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "").trim().slice(0, 100);
  return cleaned || "statement";
}

export function validateStatementUpload(input: { name: string; mimeType: string; bytes: Uint8Array }): UploadCheck {
  const { bytes } = input;
  const declared = input.mimeType.trim().toLowerCase();
  const displayName = cleanDisplayName(input.name);
  if (bytes.length === 0) return { ok: false, reason: "The file is empty." };

  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    if (declared && declared !== "application/pdf" && declared !== "application/octet-stream") return { ok: false, reason: "The file type does not match its contents." };
    if (bytes.length > MAX_BINARY_BYTES) return { ok: false, reason: "The PDF is larger than 6 MB." };
    return { ok: true, kind: "pdf", mimeType: "application/pdf", displayName };
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) || startsWith(bytes, [0xff, 0xd8, 0xff])) {
    const mimeType = bytes[0] === 0x89 ? "image/png" : "image/jpeg";
    if (declared && declared !== mimeType && declared !== "application/octet-stream") return { ok: false, reason: "The file type does not match its contents." };
    if (bytes.length > MAX_BINARY_BYTES) return { ok: false, reason: "The image is larger than 6 MB." };
    return { ok: true, kind: "image", mimeType, displayName };
  }

  // Anything else must be plain text. Spreadsheets, archives, executables and scripts all fail here.
  if (!CSV_TYPES.has(declared)) return { ok: false, reason: "Upload a CSV, PDF, PNG or JPEG statement." };
  if (bytes.length > MAX_CSV_BYTES) return { ok: false, reason: "The CSV is larger than 2 MB." };
  const sample = bytes.subarray(0, 4096);
  if (sample.includes(0)) return { ok: false, reason: "This does not look like a text CSV file." };
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, [0x4d, 0x5a]) || startsWith(bytes, [0x7f, 0x45, 0x4c, 0x46])) {
    return { ok: false, reason: "Upload a CSV, PDF, PNG or JPEG statement." };
  }
  return { ok: true, kind: "csv", mimeType: "text/csv", displayName };
}
