import { NextResponse, type NextRequest } from "next/server";
import { placeDetailsForPlace } from "@/lib/place-items";
import { createClient } from "@/lib/supabase/server";

/**
 * GET /api/items/:id/places/:placeId/details — live address, price level and
 * current opening hours for one place of a save. Fetched from Google (cached
 * in memory for an hour), never stored.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/items/[id]/places/[placeId]/details">) {
  const { id, placeId } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });

  const r = await placeDetailsForPlace(supabase, id, placeId);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, place: r.value });
}
