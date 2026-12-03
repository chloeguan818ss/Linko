import { NextResponse, type NextRequest } from "next/server";
import { placeCandidatesForItem } from "@/lib/place-items";
import { createClient } from "@/lib/supabase/server";

async function candidates(id: string, placeId: string | null, q: string | null) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });
  const r = await placeCandidatesForItem(supabase, id, placeId, q);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, query: r.value.query, candidates: r.value.candidates });
}

/** GET /api/items/:id/place-candidates?place=<item_places id> — top 3 Google places for that place's stored name. Nothing is stored. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/items/[id]/place-candidates">) {
  return candidates((await ctx.params).id, request.nextUrl.searchParams.get("place"), null);
}

/**
 * POST /api/items/:id/place-candidates {q, place_id?} — top 3 for what the
 * member typed or pasted (a Google Maps link is turned into its place name).
 * POST, so the typed text is not written to request logs as part of the URL.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/items/[id]/place-candidates">) {
  type Body = { q?: unknown; place_id?: unknown } | null;
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ ok: false, error: "Send JSON: {q}" }, { status: 400 });
  }
  const q = body?.q;
  if (typeof q !== "string" || !q.trim()) return NextResponse.json({ ok: false, error: "Type a place name to search for." }, { status: 400 });
  const placeId = typeof body?.place_id === "string" ? body.place_id : null;
  return candidates((await ctx.params).id, placeId, q.slice(0, 1000));
}
