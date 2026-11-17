import { NextResponse, type NextRequest } from "next/server";
import { confirmLocation } from "@/lib/place-items";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/** POST /api/items/:id/confirm-location {google_place_id} — the owner picks the right place. */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/items/[id]/confirm-location">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Send JSON: {google_place_id}" }, { status: 400 });
  }
  const placeId = (body as { google_place_id?: unknown } | null)?.google_place_id;
  const r = await confirmLocation(supabase, createAdminClient(), id, placeId);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, ...r.value, location_confirmed: true });
}
