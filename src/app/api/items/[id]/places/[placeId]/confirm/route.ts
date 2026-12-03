import { NextResponse, type NextRequest } from "next/server";
import { confirmPlace } from "@/lib/place-items";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * POST /api/items/:id/places/:placeId/confirm
 *   {}                  -> "Confirm location": the match Linko found is right.
 *   {google_place_id}   -> "Change location": the member picked another place.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/items/[id]/places/[placeId]/confirm">) {
  const { id, placeId } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });

  let body: { google_place_id?: unknown } = {};
  const raw = await request.text();
  if (raw.trim()) {
    try {
      body = (JSON.parse(raw) ?? {}) as typeof body;
    } catch {
      return NextResponse.json({ ok: false, error: "Send JSON: {} or {google_place_id}" }, { status: 400 });
    }
  }
  const r = await confirmPlace(supabase, createAdminClient(), id, placeId, body.google_place_id ?? null);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, place: r.value });
}
