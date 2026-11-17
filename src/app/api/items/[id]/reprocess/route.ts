import { after, NextResponse, type NextRequest } from "next/server";
import { runProcessItem } from "@/lib/capture/run";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

/** POST /api/items/:id/reprocess — the signed-in owner reruns processItem on their item. */
export async function POST(_request: NextRequest, ctx: RouteContext<"/api/items/[id]/reprocess">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });

  // RLS: only the owner can see the row, so anyone else gets 404.
  const { data: item } = await supabase.from("saved_items_view").select("id, effective_status").eq("id", id).maybeSingle();
  if (!item) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  // Already being read: do not start a second run (each run can call the Claude API).
  if (item.effective_status === "processing") {
    return NextResponse.json({ ok: false, error: "Linko is already reading this post." }, { status: 409 });
  }

  await createAdminClient()
    .from("saved_items")
    .update({ capture_status: "processing", capture_error: null })
    .eq("id", id);
  after(() => runProcessItem(id));
  return NextResponse.json({ ok: true, id, message: "Reprocessing" }, { status: 202 });
}
