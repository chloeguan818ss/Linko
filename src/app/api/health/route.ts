import { createAdminClient } from "@/lib/supabase/admin";

/**
 * GET /api/health — {ok, db}. Runs one trivial database query, so the daily
 * Vercel cron that calls it (vercel.json) also keeps a free Supabase project
 * from pausing after a week without activity.
 */
export async function GET() {
  let db: "ok" | "unreachable" | "not configured";
  try {
    const { error } = await createAdminClient().from("profiles").select("id", { head: true, count: "exact" }).limit(1);
    db = error ? "unreachable" : "ok";
  } catch {
    db = "not configured";
  }
  return Response.json({ ok: db === "ok", db }, { status: db === "ok" ? 200 : 503, headers: { "cache-control": "no-store" } });
}
