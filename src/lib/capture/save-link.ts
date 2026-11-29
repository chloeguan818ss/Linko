import "server-only";

import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { runProcessItem } from "@/lib/capture/run";
import { cleanUrl, extractFirstUrl, isSupportedApp, parsePostId, storedSourceApp } from "@/lib/capture/url";

type Db = SupabaseClient<Database>;

export const RATE_LIMIT_PER_HOUR = 60;

export type SaveLinkResult = {
  status: number;
  body: { ok: true; id: string; message: string; duplicate?: true } | { ok: false; error: string };
};

const fail = (status: number, error: string): SaveLinkResult => ({ status, body: { ok: false, error } });

/**
 * Saves one shared link for a member who is already known and invited. Shared by
 * the iOS Shortcut (POST /api/capture, member found by capture code) and the
 * paste-a-link box on the Saves screen (POST /api/items, member from the session).
 * Answers at once; the post is read after the response with next/server after().
 */
export async function saveLink(db: Db, userId: string, link: unknown, note: unknown): Promise<SaveLinkResult> {
  if (typeof link !== "string" || !link.trim()) return fail(400, "Missing link");
  if (link.length > 5000) return fail(400, "Link is too long");
  const url = extractFirstUrl(link);
  if (!url) return fail(400, "No link found in what was shared");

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
  const duplicate = (id: string): SaveLinkResult => ({
    status: 200,
    body: { ok: true, id, duplicate: true, message: "Already in Linko" },
  });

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
  return { status: 200, body: { ok: true, id: row.id, message: "Saved to Linko" } };
}
