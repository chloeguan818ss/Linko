import "server-only";

import { aiConfigured, classifyItem } from "@/lib/ai/classify";
import { createAdminClient } from "@/lib/supabase/admin";
import { processItem } from "./process-item";
import { readLink } from "./read-link";

/** processItem wired to the real database (service role), link reader and AI. */
export function runProcessItem(id: string) {
  return processItem(id, {
    db: createAdminClient(),
    readLink,
    classify: aiConfigured() ? (input) => classifyItem(input) : undefined,
  });
}
