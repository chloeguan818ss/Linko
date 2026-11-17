import { NextResponse, type NextRequest } from "next/server";
import { placeCandidatesForItem } from "@/lib/place-items";
import { createClient } from "@/lib/supabase/server";

async function candidates(id: string, q: string | null) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });
  const r = await placeCandidatesForItem(supabase, id, q);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, candidates: r.value });
}

/** GET /api/items/:id/place-candidates — top 3 Google places for the save's stored place name. Nothing is stored. */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/items/[id]/place-candidates">) {
  return candidates((await ctx.params).id, null);
}

/**
 * POST /api/items/:id/place-candidates {q} — top 3 for a name the member typed.
 * POST, so the typed text is not written to request logs as part of the URL.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/items/[id]/place-candidates">) {
  let q: unknown = null;
  try {
    q = ((await request.json()) as { q?: unknown } | null)?.q ?? null;
  } catch {
    return NextResponse.json({ ok: false, error: "Send JSON: {q}" }, { status: 400 });
  }
  if (typeof q !== "string" || !q.trim()) return NextResponse.json({ ok: false, error: "Type a place name to search for." }, { status: 400 });
  return candidates((await ctx.params).id, q.slice(0, 300));
}
