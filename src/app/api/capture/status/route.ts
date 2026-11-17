import { NextResponse } from "next/server";
import { findUserByCaptureCode } from "@/lib/capture-code-store";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/capture/status {code, id} — status of one of the code owner's own
 * saves, for `npm run verify:prod`. The code goes in the body, never the URL.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) ?? {};
  } catch {
    return NextResponse.json({ ok: false, error: "Send JSON: {code, id}" }, { status: 400 });
  }
  const { code, id } = body;
  if (typeof code !== "string" || typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ ok: false, error: "Send JSON: {code, id}" }, { status: 400 });
  }
  const userId = await findUserByCaptureCode(code);
  if (!userId) return NextResponse.json({ ok: false, error: "Unknown code" }, { status: 401 });

  const { data } = await createAdminClient()
    .from("saved_items_view")
    .select("id, source_app, effective_status, effective_error, category, subcategory, summary, google_place_id, latitude, saved_at, ready_at")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  return NextResponse.json({
    ok: true,
    id: data.id,
    source_app: data.source_app,
    capture_status: data.effective_status,
    capture_error: data.effective_error,
    category: data.category,
    subcategory: data.subcategory,
    summary: data.summary,
    location_found: Boolean(data.google_place_id),
    has_coordinates: data.latitude !== null,
    saved_at: data.saved_at,
    ready_at: data.ready_at,
  });
}
