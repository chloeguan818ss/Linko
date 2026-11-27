import { after, NextResponse } from "next/server";
import { isInvitedUser } from "@/lib/access-server";
import { findUserByCaptureCode } from "@/lib/capture-code-store";
import { runProcessItem } from "@/lib/capture/run";
import { cleanUrl, extractFirstUrl, isSupportedApp, parsePostId, storedSourceApp } from "@/lib/capture/url";
import { createAdminClient } from "@/lib/supabase/admin";

// Reading the post happens after the response (next/server after()), inside this
// function's time limit: 60 s covers the pipeline's 45 s deadline (PIPELINE_DEADLINE_MS).
export const maxDuration = 60;

const RATE_LIMIT_PER_HOUR = 60;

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

  const url = extractFirstUrl(link);
  if (!url) return fail(400, "No link found in what was shared");

  const userId = await findUserByCaptureCode(code);
  if (!userId) return fail(401, "Unknown code. Open Linko setup to get your code.");

  const db = createAdminClient();
  // A member removed from ALLOWED_EMAILS can no longer save with an old code.
  if (!(await isInvitedUser(db, userId))) return fail(403, "Linko is invite-only.");

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await db
    .from("saved_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("saved_at", hourAgo);
  if ((count ?? 0) >= RATE_LIMIT_PER_HOUR) return fail(429, "Too many saves this hour. Try again later.");

  const sourceApp = storedSourceApp(url);
  const supported = isSupportedApp(sourceApp);
  const postId = supported ? parsePostId(url) : null;

  const existing = async () => {
    if (!postId) return null;
    const { data } = await db
      .from("saved_items")
      .select("id")
      .eq("user_id", userId)
      .eq("source_app", sourceApp)
      .eq("post_id", postId)
      .maybeSingle();
    return data?.id ?? null;
  };
  const duplicate = (id: string) =>
    NextResponse.json({ ok: true, id, duplicate: true, message: "Already in Linko" });

  const before = await existing();
  if (before) return duplicate(before);

  const userNote = typeof note === "string" && note.trim() ? note.trim().slice(0, 2000) : null;
  const { data: row, error } = await db
    .from("saved_items")
    .insert({
      user_id: userId,
      source_url: url,
      source_app: sourceApp,
      resolved_url: cleanUrl(url),
      post_id: postId,
      user_note: userNote,
      capture_status: supported ? "processing" : "needs_input",
      capture_error: supported ? null : "unsupported source",
    })
    .select("id")
    .single();

  if (error?.code === "23505") {
    const id = await existing();
    if (id) return duplicate(id);
  }
  if (error || !row) {
    console.error(JSON.stringify({ event: "capture_insert_failed", code: error?.code }));
    return fail(500, "Could not save. Please try again.");
  }

  if (supported) after(() => runProcessItem(row.id));

  return NextResponse.json({ ok: true, id: row.id, message: "Saved to Linko" });
}
