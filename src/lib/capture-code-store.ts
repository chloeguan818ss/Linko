import "server-only";

import { hashCaptureCode, isWellFormedCaptureCode, normalizeCaptureCode } from "@/lib/capture-code";
import { requireEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/** Looks up the user id whose capture_code_hash equals the given hash, or null. */
export type HashLookup = (hash: string) => Promise<string | null>;

async function lookupInSupabase(hash: string): Promise<string | null> {
  const { data, error } = await createAdminClient()
    .from("profiles")
    .select("id")
    .eq("capture_code_hash", hash)
    .maybeSingle();
  if (error) throw new Error(`capture code lookup failed: ${error.message}`);
  return data?.id ?? null;
}

/**
 * Returns the user id for a capture code, or null. Normalizes the input (trim,
 * remove dashes and spaces; case-sensitive). The plain code is never stored or logged.
 */
export async function findUserByCaptureCode(
  code: string,
  deps: { lookup?: HashLookup; pepper?: string } = {},
): Promise<string | null> {
  const normalized = normalizeCaptureCode(code);
  if (!isWellFormedCaptureCode(normalized)) return null;
  const pepper = deps.pepper ?? requireEnv("CAPTURE_CODE_PEPPER");
  return (deps.lookup ?? lookupInSupabase)(hashCaptureCode(normalized, pepper));
}
