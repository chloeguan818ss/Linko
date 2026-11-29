import { NextResponse } from "next/server";
import { isAllowedEmail } from "@/lib/access";
import { saveLink } from "@/lib/capture/save-link";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Reading the post happens after the response (next/server after()), inside this
// function's time limit: 60 s covers the pipeline's 45 s deadline (PIPELINE_DEADLINE_MS).
export const maxDuration = 60;

/**
 * POST /api/items  {link, note?}  — the paste-a-link box on the Saves screen.
 * Same as the Shortcut's /api/capture, but the member comes from their session,
 * so no capture code or Shortcut is needed.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });
  if (!isAllowedEmail(auth.user.email)) return NextResponse.json({ ok: false, error: "Linko is invite-only." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Send JSON: {link, note}" }, { status: 400 });
  }
  const { link, note } = (body ?? {}) as Record<string, unknown>;
  const result = await saveLink(createAdminClient(), auth.user.id, link, note);
  return NextResponse.json(result.body, { status: result.status });
}
