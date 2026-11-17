import { execFileSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

type LocalStatus = { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string };

let cached: LocalStatus | null = null;

/** Reads URL and keys of the LOCAL Supabase started by `npm run db:start`. Never a hosted project. */
export function localSupabase(): LocalStatus {
  if (cached) return cached;
  let out: string;
  try {
    out = execFileSync("npx", ["supabase", "status", "-o", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    throw new Error("Local Supabase is not running. Start it with: npm run db:start");
  }
  const status = JSON.parse(out) as LocalStatus;
  const host = new URL(status.API_URL).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`Refusing to run integration tests against non-local Supabase at ${host}`);
  }
  cached = status;
  return status;
}

export function adminClient(): SupabaseClient<Database> {
  const s = localSupabase();
  return createClient<Database>(s.API_URL, s.SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function anonClient(): SupabaseClient<Database> {
  const s = localSupabase();
  return createClient<Database>(s.API_URL, s.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Creates a confirmed user and returns a client signed in as that user. */
export async function createSignedInUser(label: string, fullName?: string) {
  const admin = adminClient();
  const email = `${label}-${crypto.randomUUID()}@linko.test`;
  const password = `pw-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: fullName ? { full_name: fullName } : {},
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");

  const client = anonClient();
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  return { id: data.user.id, email, client };
}

export async function deleteUser(id: string) {
  await adminClient().auth.admin.deleteUser(id);
}
