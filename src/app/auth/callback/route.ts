import { NextResponse, type NextRequest } from "next/server";
import { isAllowedEmail } from "@/lib/access";
import { removeUninvitedUser } from "@/lib/access-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Google -> Supabase -> here with ?code=... Exchange it for a cookie session,
// then send members without a capture code to /setup, everyone else home.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  if (!code) return NextResponse.redirect(`${origin}/login?error=missing_code`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return NextResponse.redirect(`${origin}/login?error=exchange_failed`);

  // Invite-only: sign out, and remove a brand-new uninvited account (and so its profiles row).
  if (!isAllowedEmail(data.user.email)) {
    await supabase.auth.signOut();
    await removeUninvitedUser(createAdminClient(), data.user.id);
    return NextResponse.redirect(`${origin}/invite-only`);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("capture_code_hash")
    .eq("id", data.user.id)
    .maybeSingle();

  return NextResponse.redirect(`${origin}${profile?.capture_code_hash ? "/" : "/setup"}`);
}
