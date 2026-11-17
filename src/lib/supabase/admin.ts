import "server-only";

import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { requireEnv } from "@/lib/env";

/**
 * Admin client with the service role key. BYPASSES Row Level Security.
 * Server code only (route handlers, server functions, background steps).
 * Never import this from a client component: `server-only` breaks the build,
 * and src/lib/supabase/admin-import.test.ts fails the tests.
 */
export function createAdminClient() {
  return createClient<Database>(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
