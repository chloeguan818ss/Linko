import "server-only";

import { aiConfigured, classifyItem } from "@/lib/ai/classify";
import { findPlace } from "@/lib/places";
import { createAdminClient } from "@/lib/supabase/admin";
import { markFailed, processItem } from "./process-item";
import { readLink } from "./read-link";

/**
 * processItem wired to the real database (service role), link reader, AI and
 * Places. Never throws: if even the wiring fails (e.g. a missing environment
 * variable), the row is marked failed instead of staying in processing.
 */
export async function runProcessItem(id: string) {
  try {
    return await processItem(id, {
      db: createAdminClient(),
      readLink,
      classify: aiConfigured() ? (input) => classifyItem(input) : undefined,
      findPlace: process.env.GOOGLE_PLACES_API_KEY ? (input) => findPlace(input) : undefined,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(JSON.stringify({ event: "process_item_crashed", id, error: message.slice(0, 200) }));
    try {
      await markFailed(createAdminClient(), id, `pipeline: ${message}`);
    } catch {
      // Database unreachable too; saved_items_view shows the row as needs_input after 2 minutes.
    }
    return { status: "failed" as const, error: message };
  }
}
