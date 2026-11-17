import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isAllowedEmail } from "@/lib/access";

type Db = SupabaseClient<Database>;

/**
 * A Google account that is not invited: if it is brand new (no capture code, no
 * saves), delete the auth user, which also deletes its profiles row (on delete
 * cascade). A member who was invited before and later removed keeps their data;
 * they are only signed out. Returns whether the account was deleted.
 */
export async function removeUninvitedUser(admin: Db, userId: string): Promise<boolean> {
  const [{ data: profile }, { count }] = await Promise.all([
    admin.from("profiles").select("capture_code_hash").eq("id", userId).maybeSingle(),
    admin.from("saved_items").select("id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  if (profile?.capture_code_hash || (count ?? 0) > 0) return false;
  const { error } = await admin.auth.admin.deleteUser(userId);
  return !error;
}

/** True if the member behind a capture code is (still) invited. */
export async function isInvitedUser(admin: Db, userId: string): Promise<boolean> {
  const { data } = await admin.auth.admin.getUserById(userId);
  return isAllowedEmail(data.user?.email);
}
