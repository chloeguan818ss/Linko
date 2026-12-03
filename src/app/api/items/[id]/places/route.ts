import { NextResponse, type NextRequest } from "next/server";
import { addPlace, type NewPlaceInput } from "@/lib/place-items";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * POST /api/items/:id/places {google_place_id, name, activity?, when?} — the
 * owner adds another place this post mentions. `name` is the member's text;
 * coordinates come from Google for the place ID (server side).
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/items/[id]/places">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });

  let body: NewPlaceInput;
  try {
    body = ((await request.json()) ?? {}) as NewPlaceInput;
  } catch {
    return NextResponse.json({ ok: false, error: "Send JSON: {google_place_id, name}" }, { status: 400 });
  }
  const r = await addPlace(supabase, createAdminClient(), id, body);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, place: r.value }, { status: 201 });
}
