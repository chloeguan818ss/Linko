import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { processItem } from "./process-item";
import { readLink } from "./read-link";

/** processItem wired to the real database (service role) and the real link reader. */
export function runProcessItem(id: string) {
  return processItem(id, { db: createAdminClient(), readLink });
}
