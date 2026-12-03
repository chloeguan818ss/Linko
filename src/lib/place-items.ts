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
import { placeSearchText, type ResolveShortLink } from "@/lib/place-query";

/** Most places one save can hold (the AI keeps up to 10; members can add a few more). */
export const MAX_PLACES_PER_SAVE = 15;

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

const PLACE_COLUMNS = "id, saved_item_id, name, activity, when_text, location_hint, google_place_id, location_confirmed";

/** One place of the member's save, read with the member's client (RLS: another member's place is "not found"). */
async function ownPlace(userDb: Db, itemId: string, placeId: string) {
  const { data } = await userDb.from("item_places").select(PLACE_COLUMNS).eq("id", placeId).eq("saved_item_id", itemId).maybeSingle();
  return data;
}

/**
 * Top 3 Google candidates. With `q` (what the member typed or pasted; links
 * are turned into the name they carry), for that text. Otherwise for the
 * stored place's name + location hint (`placeId`, a row of item_places).
 */
export async function placeCandidatesForItem(
  userDb: Db,
  itemId: string,
  placeId: string | null,
  q: string | null,
  deps: PlacesDeps & { resolveShortLink?: ResolveShortLink } = {},
): Promise<ItemResult<{ query: string; candidates: PlaceCandidate[] }>> {
  const { data: item } = await userDb.from("saved_items").select("id, location_hint, author_name").eq("id", itemId).maybeSingle();
  if (!item) return notFound;

  if (q?.trim()) {
    const text = await placeSearchText(q, deps.resolveShortLink);
    if (!text) return { ok: false, status: 400, error: "Type the place name or address. Links other than Google Maps cannot be searched." };
    const r = await searchPlaces(text, deps);
    return r.status === "ok" ? { ok: true, value: { query: text, candidates: r.value } } : placesProblem(r.status);
  }
  if (!placeId) return { ok: false, status: 400, error: "Type a place name to search for." };
  const place = await ownPlace(userDb, itemId, placeId);
  if (!place) return notFound;
  const r = await findPlace({ place_name: place.name, location_hint: place.location_hint ?? item.location_hint, author_name: item.author_name }, deps);
  return r.status === "ok" ? { ok: true, value: { query: place.name, candidates: r.value } } : placesProblem(r.status);
}

type LocatedPlace = { id: string; google_place_id: string; latitude: number | null; longitude: number | null; location_confirmed: true };

/** Coordinates come from Google for that place ID, never from the client. If Google cannot be reached, the ID is still saved and the daily job fills in the coordinates. */
async function locationFields(googlePlaceId: string, deps: PlacesDeps) {
  const loc = await getPlaceLocation(googlePlaceId, deps);
  const coords = loc.status === "ok" ? loc.value : null;
  const now = new Date().toISOString();
  return {
    google_place_id: googlePlaceId,
    latitude: coords?.latitude ?? null,
    longitude: coords?.longitude ?? null,
    place_fetched_at: coords?.latitude != null ? now : null,
    place_lookup_at: now,
    location_confirmed: true,
  };
}

/**
 * Confirm or change one place's location.
 *  - No google_place_id: "Confirm location" — the member says the match Linko found is right.
 *    Nothing is fetched from Google; the stored ID and coordinates stay.
 *  - With google_place_id: "Change location" — the member picked another place.
 */
export async function confirmPlace(
  userDb: Db,
  adminDb: Db,
  itemId: string,
  placeId: string,
  googlePlaceId: unknown,
  deps: PlacesDeps = {},
): Promise<ItemResult<LocatedPlace>> {
  if (googlePlaceId != null && !isPlaceId(googlePlaceId)) return { ok: false, status: 400, error: "Send a google_place_id, or nothing to confirm the current match." };
  const place = await ownPlace(userDb, itemId, placeId);
  if (!place) return notFound;

  if (googlePlaceId == null) {
    if (!place.google_place_id) return { ok: false, status: 400, error: "This place has no match to confirm yet. Search for it instead." };
    const { data, error } = await adminDb
      .from("item_places")
      .update({ location_confirmed: true })
      .eq("id", placeId)
      .select("id, google_place_id, latitude, longitude")
      .single();
    if (error) throw new Error(`confirm place failed: ${error.message}`);
    return { ok: true, value: { ...data, google_place_id: data.google_place_id!, location_confirmed: true } };
  }

  const fields = await locationFields(googlePlaceId as string, deps);
  const { error } = await adminDb.from("item_places").update(fields).eq("id", placeId);
  if (error) throw new Error(`change place failed: ${error.message}`);
  return { ok: true, value: { id: placeId, google_place_id: fields.google_place_id, latitude: fields.latitude, longitude: fields.longitude, location_confirmed: true } };
}

export type NewPlaceInput = { google_place_id?: unknown; name?: unknown; activity?: unknown; when?: unknown };

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/**
 * "Add a place": the member picked a Google result for a place this post also
 * mentions. `name` is the member's own text (what they searched for), not
 * Google's name, which is never stored. The location counts as confirmed.
 */
export async function addPlace(userDb: Db, adminDb: Db, itemId: string, input: NewPlaceInput, deps: PlacesDeps = {}): Promise<ItemResult<LocatedPlace>> {
  if (!isPlaceId(input.google_place_id)) return { ok: false, status: 400, error: "Pick a place from the search results." };
  const name = text(input.name, 200);
  if (!name) return { ok: false, status: 400, error: "Give the place a name." };
  const { data: item } = await userDb.from("saved_items").select("id, user_id").eq("id", itemId).maybeSingle();
  if (!item) return notFound;

  const { count } = await adminDb.from("item_places").select("id", { count: "exact", head: true }).eq("saved_item_id", itemId);
  if ((count ?? 0) >= MAX_PLACES_PER_SAVE) return { ok: false, status: 400, error: `A save can hold up to ${MAX_PLACES_PER_SAVE} places.` };
  const { data: last } = await adminDb.from("item_places").select("position").eq("saved_item_id", itemId).order("position", { ascending: false }).limit(1).maybeSingle();

  const fields = await locationFields(input.google_place_id, deps);
  const { data, error } = await adminDb
    .from("item_places")
    .insert({
      saved_item_id: itemId,
      user_id: item.user_id, // the owner trigger sets this from the save in any case
      position: (last?.position ?? -1) + 1,
      name,
      activity: text(input.activity, 200),
      when_text: text(input.when, 200),
      added_by: "member",
      ...fields,
    })
    .select("id")
    .single();
  if (error) throw new Error(`add place failed: ${error.message}`);
  return { ok: true, value: { id: data.id, google_place_id: fields.google_place_id, latitude: fields.latitude, longitude: fields.longitude, location_confirmed: true } };
}

/** Live details (address, price level, current opening hours) for one place. Nothing is stored. */
export async function placeDetailsForPlace(userDb: Db, itemId: string, placeId: string, deps: PlacesDeps = {}): Promise<ItemResult<PlaceDetails>> {
  const place = await ownPlace(userDb, itemId, placeId);
  if (!place) return notFound;
  if (!place.google_place_id) return { ok: false, status: 404, error: "This place has no location yet." };
  const r = await getPlaceDetails(place.google_place_id, deps);
  return r.status === "ok" ? { ok: true, value: r.value } : placesProblem(r.status);
}

/**
 * Daily job (GET /api/cron/places), over every place of every save (item_places):
 *  1. refresh coordinates older than 25 days from the place ID (cheapest Details SKU),
 *  2. retry lookups skipped by the daily cap (places of place saves never looked up),
 *  3. delete coordinates older than 30 days (Google's caching limit).
 * Every call goes through the same daily cap. saved_items' copy of the first
 * place follows through the database trigger.
 */
export async function refreshPlaces(adminDb: Db, deps: PlacesDeps = {}, limit = 100) {
  const result = { refreshed: 0, located: 0, cleared: 0, stoppedBy: null as string | null };
  const staleBefore = new Date(Date.now() - 25 * 24 * 60 * 60 * 1000).toISOString();

  const { data: stale } = await adminDb
    .from("item_places")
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
      .from("item_places")
      .update({ latitude: r.value.latitude, longitude: r.value.longitude, place_fetched_at: new Date().toISOString() })
      .eq("id", row.id);
    result.refreshed++;
  }

  if (!result.stoppedBy || result.stoppedBy === "error") {
    const { data: missing } = await adminDb
      .from("item_places")
      .select("id, name, location_hint, saved_items!inner(category, location_hint, author_name)")
      .eq("saved_items.category", "place")
      .is("google_place_id", null)
      .is("place_lookup_at", null)
      .eq("location_confirmed", false)
      .limit(limit);
    for (const row of missing ?? []) {
      const r = await findPlace(
        { place_name: row.name, location_hint: row.location_hint ?? row.saved_items.location_hint, author_name: row.saved_items.author_name },
        deps,
      );
      if (r.status === "capped" || r.status === "not_configured") {
        result.stoppedBy = r.status;
        break;
      }
      const now = new Date().toISOString();
      const top = r.status === "ok" ? r.value[0] : undefined;
      await adminDb
        .from("item_places")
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
