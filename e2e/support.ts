import { existsSync } from "node:fs";
import path from "node:path";
import type { BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/database.types";
import { SEEDED_COLUMNS, seedItems, seedPlaces } from "../scripts/seed-data";

/** Local Supabase only: reads .env.local and refuses any non-local URL. */
export function localEnv() {
  const envFile = path.join(process.cwd(), ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const host = url ? new URL(url).hostname : "";
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error("e2e needs a local Supabase in .env.local (npm run db:start; values from npx supabase status).");
  }
  return { url, anon, service };
}

export function adminDb() {
  const e = localEnv();
  return createClient<Database>(e.url, e.service, { auth: { persistSession: false } });
}

/**
 * Creates a member with 12 seeded saves and signs the browser context in by
 * setting the @supabase/ssr session cookie (Google sign-in cannot run in tests).
 */
export async function seededMember(context: BrowserContext, baseURL: string, label = "e2e", emailOverride?: string) {
  const e = localEnv();
  const admin = adminDb();
  const email = emailOverride ?? `${label}-${Date.now()}@linko.test`;
  const password = `pw-${crypto.randomUUID()}`;
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Test Member" },
  });
  if (error || !created.user) throw error ?? new Error("createUser failed");
  const userId = created.user.id;
  await admin.from("profiles").update({ capture_code_hash: `test-${userId}`, capture_code_created_at: new Date().toISOString() }).eq("id", userId);
  const { data: seeded, error: seedError } = await admin.from("saved_items").insert(seedItems(userId)).select(SEEDED_COLUMNS);
  if (seedError) throw seedError;
  const { error: placesError } = await admin.from("item_places").insert(seedPlaces(seeded));
  if (placesError) throw placesError;

  const anon = createClient<Database>(e.url, e.anon, { auth: { persistSession: false } });
  const { data: signIn, error: signInError } = await anon.auth.signInWithPassword({ email, password });
  if (signInError || !signIn.session) throw signInError ?? new Error("sign-in failed");
  const ref = new URL(e.url).hostname.split(".")[0];
  await context.addCookies([
    {
      name: `sb-${ref}-auth-token`,
      value: `base64-${Buffer.from(JSON.stringify(signIn.session)).toString("base64url")}`,
      url: baseURL,
    },
  ]);
  return { userId, email, cleanup: () => admin.auth.admin.deleteUser(userId) };
}
