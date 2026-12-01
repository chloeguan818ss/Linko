import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { getPlaceDetails, searchPlaces, type PlacesDeps } from "@/lib/places";
import { distanceKm, type LatLng, type PlanCandidate } from "./planner";

type Db = SupabaseClient<Database>;

/** At most this many saved places are considered (nearest to the start), to keep live hour lookups cheap. */
export const MAX_CANDIDATES = 15;

export type LoadedCandidates = {
  candidates: PlanCandidate[];
  /** Place saves that have no map location yet (so cannot be planned). */
  withoutLocation: number;
};

/**
 * The member's place saves that have coordinates and are not done or dismissed,
 * nearest to the start first, with live names, addresses and opening hours from
 * Google (fetched, never stored). Reads with the member's own client (RLS applies).
 */
export async function loadCandidates(userDb: Db, start: LatLng, deps: PlacesDeps = {}): Promise<LoadedCandidates> {
  const { data, error } = await userDb
    .from("saved_items_view")
    .select("id, place_name, title, summary, subcategory, latitude, longitude, google_place_id, plan_status")
    .eq("category", "place");
  if (error) throw new Error(`could not load saves: ${error.message}`);

  const open = (data ?? []).filter((r) => r.plan_status !== "done" && r.plan_status !== "dismissed");
  const located = open.filter((r) => r.latitude !== null && r.longitude !== null && r.id);
  const nearest = located
    .map((r) => ({ r, km: distanceKm(start, { lat: r.latitude!, lng: r.longitude! }) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, MAX_CANDIDATES)
    .map((x) => x.r);

  const candidates = await Promise.all(
    nearest.map(async (r): Promise<PlanCandidate> => {
      const details = r.google_place_id ? await getPlaceDetails(r.google_place_id, deps) : null;
      const d = details?.status === "ok" ? details.value : null;
      return {
        id: r.id!,
        name: d?.name ?? r.place_name ?? r.title ?? r.summary ?? "Saved place",
        summary: r.summary,
        subcategory: r.subcategory,
        lat: r.latitude!,
        lng: r.longitude!,
        google_place_id: r.google_place_id,
        address: d?.address ?? null,
        periods: d?.periods ?? null,
        priceLevel: d?.price_level ?? null,
      };
    }),
  );
  return { candidates, withoutLocation: open.length - located.length };
}

/** A typed starting point ("UCSD", "Convoy St") to coordinates via Google Text Search. */
export async function geocodeStart(query: string, deps: PlacesDeps = {}): Promise<LatLng | null> {
  const r = await searchPlaces(query, deps);
  if (r.status !== "ok") return null;
  const hit = r.value.find((c) => c.latitude !== null && c.longitude !== null);
  return hit ? { lat: hit.latitude!, lng: hit.longitude! } : null;
}
