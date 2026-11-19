import { NextResponse, type NextRequest } from "next/server";
import { placeCandidatesForItem } from "@/lib/place-items";
import { createClient } from "@/lib/supabase/server";

/** GET /api/items/:id/place-candidates[?q=...] — top 3 Google places for the owner's save. Nothing is stored. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/items/[id]/place-candidates">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });

  const r = await placeCandidatesForItem(supabase, id, request.nextUrl.searchParams.get("q"));
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, candidates: r.value });
}
