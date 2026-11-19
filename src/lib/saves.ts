"use client";

import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/lib/database.types";

type ViewRow = Database["public"]["Views"]["saved_items_view"]["Row"];

/** Columns a list card needs. Read from saved_items_view with the member's own client (RLS applies). */
export const CARD_COLUMNS =
  "id, saved_at, source_app, source_url, title, summary, image_url, category, subcategory, topic, place_name, effective_status, plan_status, location_confirmed, needs_location, latitude, longitude, google_place_id";

export type SaveCardData = Pick<
  ViewRow,
  | "id" | "saved_at" | "source_app" | "source_url" | "title" | "summary" | "image_url" | "category" | "subcategory"
  | "topic" | "place_name" | "effective_status" | "plan_status" | "location_confirmed" | "needs_location"
  | "latitude" | "longitude" | "google_place_id"
>;

export type SavesSource = {
  list: () => Promise<SaveCardData[]>;
  search: (q: string) => Promise<SaveCardData[]>;
};

export function supabaseSavesSource(): SavesSource {
  // Created on first use, not during render: "/" is prerendered at build time.
  let client: ReturnType<typeof createClient> | null = null;
  const supabase = new Proxy({} as ReturnType<typeof createClient>, {
    get: (_t, prop) => Reflect.get((client ??= createClient()), prop),
  });
  return {
    async list() {
      const { data, error } = await supabase
        .from("saved_items_view")
        .select(CARD_COLUMNS)
        .order("saved_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return (data ?? []) as SaveCardData[];
    },
    async search(q: string) {
      const { data, error } = await supabase.rpc("search_saved_items", { q }).select(CARD_COLUMNS);
      if (error) throw new Error(error.message);
      return (data ?? []) as SaveCardData[];
    },
  };
}
