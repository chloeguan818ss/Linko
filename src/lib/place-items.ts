import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  findPlace,
  getPlaceDetails,
  getPlaceLocation,
  searchPlaces,
  type PlaceCandidate,
  type PlaceDetails,
  type PlacesDeps,
} from "@/lib/places";

type Db = SupabaseClient<Database>;

/** Google place IDs are URL-safe tokens. */
export function isPlaceId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{10,300}$/.test(value);
}

export type ItemResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 400 | 404 | 503; error: string };

const notFound = { ok: false, status: 404, error: "Not found" } as const;

function placesProblem(status: "not_configured" | "capped" | "error"): ItemResult<never> {
  if (status === "capped") return { ok: false, status: 503, error: "Place search is paused for today. Try again tomorrow." };
  if (status === "not_configured") return { ok: false, status: 503, error: "Place search is not set up yet." };
  return { ok: false, status: 503, error: "Place search is not available right now." };
}

/**
 * Top 3 candidates for the member's item: for `q` if given, else for the stored
 * place name + location hint. `userDb` is the member's own client, so RLS
 * makes another member's item look like it does not exist.
 */
export async function placeCandidatesForItem(
  userDb: Db,
  itemId: string,
  q: string | null,
  deps: PlacesDeps = {},
): Promise<ItemResult<PlaceCandidate[]>> {
  const { data: item } = await userDb
    .from("saved_items")
    .select("id, place_name, location_hint, author_name")
    .eq("id", itemId)
    .maybeSingle();
  if (!item) return notFound;

  const typed = q?.trim();
  if (!typed && !item.place_name) return { ok: false, status: 400, error: "Type a place name to search for." };
  const r = typed ? await searchPlaces(typed, deps) : await findPlace(item, deps);
  return r.status === "ok" ? { ok: true, value: r.value } : placesProblem(r.status);
}

/**
 * Stores the member's chosen place and sets location_confirmed = true. The
 * coordinates come from Google for that place ID (never from the client). If
 * Google cannot be reached, the place ID is still saved and the daily job
 * fills in the coordinates.
 */
export async function confirmLocation(
  userDb: Db,
  adminDb: Db,
  itemId: string,
  placeId: unknown,
  deps: PlacesDeps = {},
): Promise<ItemResult<{ id: string; google_place_id: string; latitude: number | null; longitude: number | null }>> {
  if (!isPlaceId(placeId)) return { ok: false, status: 400, error: "Send a google_place_id." };
  const { data: item } = await userDb.from("saved_items").select("id").eq("id", itemId).maybeSingle();
  if (!item) return notFound;

  const loc = await getPlaceLocation(placeId, deps);
  const coords = loc.status === "ok" ? loc.value : null;
  const now = new Date().toISOString();
  const { error } = await adminDb
    .from("saved_items")
    .update({
      google_place_id: placeId,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      place_fetched_at: coords?.latitude != null ? now : null,
      place_lookup_at: now,
      location_confirmed: true,
    })
    .eq("id", itemId);
  if (error) throw new Error(`confirm location failed: ${error.message}`);
  return { ok: true, value: { id: itemId, google_place_id: placeId, latitude: coords?.latitude ?? null, longitude: coords?.longitude ?? null } };
}

/** Live details (address, price level, current opening hours) for the item screen. Nothing is stored. */
export async function placeDetailsForItem(userDb: Db, itemId: string, deps: PlacesDeps = {}): Promise<ItemResult<PlaceDetails>> {
  const { data: item } = await userDb.from("saved_items").select("id, google_place_id").eq("id", itemId).maybeSingle();
  if (!item) return notFound;
  if (!item.google_place_id) return { ok: false, status: 404, error: "This save has no location yet." };
  const r = await getPlaceDetails(item.google_place_id, deps);
  return r.status === "ok" ? { ok: true, value: r.value } : placesProblem(r.status);
}

/**
 * Daily job (GET /api/cron/places):
 *  1. refresh coordinates older than 25 days from the place ID (cheapest Details SKU),
 *  2. retry lookups skipped by the daily cap (place saves never looked up),
 *  3. delete coordinates older than 30 days (Google's caching limit).
 * Every call goes through the same daily cap.
 */
export async function refreshPlaces(adminDb: Db, deps: PlacesDeps = {}, limit = 100) {
  const result = { refreshed: 0, located: 0, cleared: 0, stoppedBy: null as string | null };
  const staleBefore = new Date(Date.now() - 25 * 24 * 60 * 60 * 1000).toISOString();

  const { data: stale } = await adminDb
    .from("saved_items")
    .select("id, google_place_id")
    .not("google_place_id", "is", null)
    .or(`place_fetched_at.lt.${staleBefore},and(place_fetched_at.is.null,location_confirmed.eq.true)`)
    .limit(limit);
  for (const row of stale ?? []) {
    const r = await getPlaceLocation(row.google_place_id!, deps);
    if (r.status !== "ok") {
      result.stoppedBy = r.status;
      if (r.status === "capped" || r.status === "not_configured") break;
      continue;
    }
    await adminDb
      .from("saved_items")
      .update({ latitude: r.value.latitude, longitude: r.value.longitude, place_fetched_at: new Date().toISOString() })
      .eq("id", row.id);
    result.refreshed++;
  }

  if (!result.stoppedBy || result.stoppedBy === "error") {
    const { data: missing } = await adminDb
      .from("saved_items")
      .select("id, place_name, location_hint, author_name")
      .eq("category", "place")
      .not("place_name", "is", null)
      .is("google_place_id", null)
      .is("place_lookup_at", null)
      .eq("location_confirmed", false)
      .limit(limit);
    for (const row of missing ?? []) {
      const r = await findPlace(row, deps);
      if (r.status === "capped" || r.status === "not_configured") {
        result.stoppedBy = r.status;
        break;
      }
      const now = new Date().toISOString();
      const top = r.status === "ok" ? r.value[0] : undefined;
      await adminDb
        .from("saved_items")
        .update(
          top
            ? { google_place_id: top.google_place_id, latitude: top.latitude, longitude: top.longitude, place_fetched_at: top.latitude !== null ? now : null, place_lookup_at: now }
            : { place_lookup_at: now },
        )
        .eq("id", row.id);
      if (top) result.located++;
    }
  }

  const { data: cleared } = await adminDb.rpc("clear_expired_place_coordinates");
  result.cleared = cleared ?? 0;
  return result;
}
