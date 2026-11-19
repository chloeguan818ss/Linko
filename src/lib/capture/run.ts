import "server-only";

import { aiConfigured, classifyItem } from "@/lib/ai/classify";
import { findPlace } from "@/lib/places";
import { createAdminClient } from "@/lib/supabase/admin";
import { processItem } from "./process-item";
import { readLink } from "./read-link";

/** processItem wired to the real database (service role), link reader, AI and Places. */
export function runProcessItem(id: string) {
  return processItem(id, {
    db: createAdminClient(),
    readLink,
    classify: aiConfigured() ? (input) => classifyItem(input) : undefined,
    findPlace: process.env.GOOGLE_PLACES_API_KEY ? (input) => findPlace(input) : undefined,
  });
}
