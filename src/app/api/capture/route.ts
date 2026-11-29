import { NextResponse } from "next/server";
import { isInvitedUser } from "@/lib/access-server";
import { findUserByCaptureCode } from "@/lib/capture-code-store";
import { saveLink } from "@/lib/capture/save-link";
import { extractFirstUrl } from "@/lib/capture/url";
import { createAdminClient } from "@/lib/supabase/admin";

// Reading the post happens after the response (next/server after()), inside this
// function's time limit: 60 s covers the pipeline's 45 s deadline (PIPELINE_DEADLINE_MS).
export const maxDuration = 60;

function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

/**
 * POST /api/capture  {link, code, note?}  — called by the iOS Shortcut.
 * Answers fast with {ok, id, message}; the post is read after the response.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Send JSON: {link, code, note}");
  }
  // "notes" is accepted too, so an older Shortcut does not silently lose its note (as in legacy/test_server.py).
  const { link, code, note: noteField, notes } = (body ?? {}) as Record<string, unknown>;
  const note = typeof noteField === "string" && noteField.trim() ? noteField : notes;
  if (typeof link !== "string" || !link.trim()) return fail(400, "Missing link");
  if (typeof code !== "string" || !code.trim()) return fail(400, "Missing code");
  if (link.length > 5000) return fail(400, "Link is too long");

  if (!extractFirstUrl(link)) return fail(400, "No link found in what was shared");

  const userId = await findUserByCaptureCode(code);
  if (!userId) return fail(401, "Unknown code. Open Linko setup to get your code.");

  const db = createAdminClient();
  // A member removed from ALLOWED_EMAILS can no longer save with an old code.
  if (!(await isInvitedUser(db, userId))) return fail(403, "Linko is invite-only.");

  const result = await saveLink(db, userId, link, note);
  return NextResponse.json(result.body, { status: result.status });
}
