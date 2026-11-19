import { createHash, randomInt } from "node:crypto";

/** Unambiguous alphabet: no 0, O, 1, l, I. Case-sensitive. 57 characters. */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export const CODE_LENGTH = 12;

/** 12 random characters (crypto RNG, uniform), shown as xxxx-xxxx-xxxx. */
export function generateCaptureCode(): string {
  let raw = "";
  for (let i = 0; i < CODE_LENGTH; i++) raw += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return formatCaptureCode(raw);
}

export function formatCaptureCode(raw: string): string {
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

/** Trim, drop dashes and whitespace. Case is kept: matching is case-sensitive. */
export function normalizeCaptureCode(input: string): string {
  return input.trim().replace(/[\s\-‐-―−]/g, "");
}

export function isWellFormedCaptureCode(normalized: string): boolean {
  if (normalized.length !== CODE_LENGTH) return false;
  for (const ch of normalized) if (!CODE_ALPHABET.includes(ch)) return false;
  return true;
}

/** sha256(pepper + code), hex. `code` must already be normalized. */
export function hashCaptureCode(normalizedCode: string, pepper: string): string {
  if (!pepper) throw new Error("CAPTURE_CODE_PEPPER is empty");
  return createHash("sha256").update(pepper + normalizedCode, "utf8").digest("hex");
}
