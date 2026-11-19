"use server";

import { generateCaptureCode, hashCaptureCode, normalizeCaptureCode } from "@/lib/capture-code";
import { requireEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type CodeResult = { ok: true; code: string } | { ok: false; error: string };

/**
 * Creates (or replaces) the signed-in member's capture code. Only the hash is
 * stored. The plain code is returned once, to be shown once, and never logged.
 */
export async function createCaptureCode(): Promise<CodeResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (!userId) return { ok: false, error: "Please sign in again." };

  const pepper = requireEnv("CAPTURE_CODE_PEPPER");
  const admin = createAdminClient();

  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateCaptureCode();
    const { error } = await admin
      .from("profiles")
      .update({
        capture_code_hash: hashCaptureCode(normalizeCaptureCode(code), pepper),
        capture_code_created_at: new Date().toISOString(),
      })
      .eq("id", userId);
    if (!error) return { ok: true, code };
    if (error.code !== "23505") break; // 23505: hash collision, try another code
  }
  return { ok: false, error: "Could not create a code. Please try again." };
}
