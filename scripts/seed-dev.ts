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
import { addDays, localDate, mondayOf, startOfDay, TEAM_TIMEZONE } from "../src/lib/metrics/time";
import { SEED_PREFIX, seedItems, SEEDED_COLUMNS, seedPlaces } from "./seed-data";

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
  const { data: inserted, error: insertError } = await db.from("saved_items").insert(seedItems(user.id)).select(`saved_at, ${SEEDED_COLUMNS}`);
  if (insertError) throw insertError;
  const { error: placesError } = await db.from("item_places").insert(seedPlaces(inserted));
  if (placesError) throw placesError;

  // A few opens so /admin/metrics has weekend retrieval to show: saves that existed
  // last weekend are opened on that Saturday or Sunday (Los Angeles), plus one
  // weekday open (which does not count). A save is never opened before it was saved.
  const lastMonday = addDays(mondayOf(localDate(new Date(), TEAM_TIMEZONE)), -7);
  const at = (day: number, hour: number) => new Date(startOfDay(addDays(lastMonday, day), TEAM_TIMEZONE).getTime() + hour * 3600_000);
  const slots = [at(5, 11), at(5, 15), at(6, 10), at(2, 19)];
  const opens: { saved_item_id: string; user_id: string; opened_at: string }[] = [];
  const oldest = [...inserted!].sort((a, b) => a.saved_at!.localeCompare(b.saved_at!));
  for (const slot of slots) {
    const candidate = oldest.find((r) => new Date(r.saved_at!) < slot && !opens.some((o) => o.saved_item_id === r.id));
    if (candidate) opens.push({ saved_item_id: candidate.id, user_id: user.id, opened_at: slot.toISOString() });
  }
  if (opens.length) {
    const { error: opensError } = await db.from("item_opens").insert(opens);
    if (opensError) throw opensError;
  }

  await db.from("bug_reports").delete().eq("user_id", user.id).like("message", "[seed]%");
  await db.from("bug_reports").insert({ user_id: user.id, page: "/map", message: "[seed] The map tab says it is not available." });
  console.log(`Seeded 12 saves, ${opens.length} opens and 1 bug report for ${user.email}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
