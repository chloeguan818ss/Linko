/**
 * npm run seed:dev [-- --email you@example.com]
 *
 * Inserts 12 realistic saves (scripts/seed-data.ts) for a user in the LOCAL
 * Supabase: the given email, or else the user who signed in most recently.
 * Replaces any earlier seeded rows for that user. Refuses non-local databases.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/database.types";
import { SEED_PREFIX, seedItems } from "./seed-data";

async function main() {
  const envFile = path.join(process.cwd(), ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local (npx supabase status).");
  const host = new URL(url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing to seed a non-local database (${host}).`);

  const db = createClient<Database>(url, key, { auth: { persistSession: false } });
  const emailArg = process.argv.indexOf("--email");
  const email = emailArg >= 0 ? process.argv[emailArg + 1] : undefined;

  const { data: list, error } = await db.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  const users = list.users.filter((u) => (email ? u.email === email : true));
  users.sort((a, b) => String(b.last_sign_in_at ?? "").localeCompare(String(a.last_sign_in_at ?? "")));
  const user = users[0];
  if (!user) throw new Error(email ? `No local user with email ${email}.` : "No local users yet. Sign in once at http://localhost:3000 first.");

  await db.from("saved_items").delete().eq("user_id", user.id).like("post_id", `${SEED_PREFIX}%`);
  const { error: insertError } = await db.from("saved_items").insert(seedItems(user.id));
  if (insertError) throw insertError;
  console.log(`Seeded 12 saves for ${user.email}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
