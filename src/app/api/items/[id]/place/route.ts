import { NextResponse, type NextRequest } from "next/server";
import { placeDetailsForItem } from "@/lib/place-items";
import { createClient } from "@/lib/supabase/server";

/**
 * GET /api/items/:id/place — live address, price level and current opening
 * hours for the item detail screen. Fetched from Google (cached in memory for
 * an hour), never stored.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/items/[id]/place">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });

  const r = await placeDetailsForItem(supabase, id);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, place: r.value });
}
