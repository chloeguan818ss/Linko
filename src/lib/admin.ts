import "server-only";

import { createClient } from "@/lib/supabase/server";

/** True if `email` is in the comma-separated ADMIN_EMAILS list (case-insensitive). */
export function isAdminEmail(email: string | null | undefined, list = process.env.ADMIN_EMAILS ?? ""): boolean {
  if (!email) return false;
  const admins = list.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return admins.includes(email.trim().toLowerCase());
}

/** The signed-in admin, or null. Checked on the server with the member's verified session. */
export async function getAdmin() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user && isAdminEmail(data.user.email) ? data.user : null;
}
