import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Google Places API (New), server only. Docs checked 2026-11-17:
 *   Text Search:   POST https://places.googleapis.com/v1/places:searchText
 *                  fields id, displayName, formattedAddress, location -> "Text Search Pro" SKU.
 *                  (priceLevel would move every search to "Text Search Enterprise", so it is not requested here.)
 *   Place Details: GET  https://places.googleapis.com/v1/places/{id}
 *                  id, location -> "Place Details Essentials"; + currentOpeningHours/priceLevel -> "Enterprise".
 * Policy: only the place ID may be stored indefinitely; lat/lng at most 30 days;
 * names, addresses, price level and hours are not stored (fetched live instead).
 */
const BASE = "https://places.googleapis.com/v1";
export const DAILY_PLACES_CAP = 300;
const SEARCH_FIELDS = "places.id,places.displayName,places.formattedAddress,places.location";
const LOCATION_FIELDS = "id,location";
const DETAIL_FIELDS = "id,displayName,formattedAddress,location,priceLevel,currentOpeningHours";
const DETAILS_TTL_MS = 60 * 60 * 1000;

export type PlaceCandidate = {
  google_place_id: string;
  name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
};

/** One opening period. day: 0 = Sunday ... 6 = Saturday; minute: minutes after midnight. close null = open around the clock. */
export type OpeningPeriod = { open: { day: number; minute: number }; close: { day: number; minute: number } | null };

export type PlaceDetails = PlaceCandidate & {
  price_level: number | null; // 0 free ... 4 very expensive
  open_now: boolean | null;
  weekday_descriptions: string[];
  /** Opening periods for the coming week (currentOpeningHours); null when Google has no hours. */
  periods: OpeningPeriod[] | null;
};

export type PlacesOutcome<T> =
  | { status: "ok"; value: T }
  | { status: "not_configured" } // no GOOGLE_PLACES_API_KEY
  | { status: "capped" } // daily cap reached
  | { status: "error"; error: string };

export type PlacesDeps = {
  apiKey?: string;
  fetch?: typeof fetch;
  /** Takes one call from today's budget; false once the cap is reached. */
  useCall?: () => Promise<boolean>;
  now?: () => number;
};

async function useCallFromDatabase(): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("use_places_call", { daily_limit: DAILY_PLACES_CAP });
  if (error) throw new Error(`places cap check failed: ${error.message}`);
  return data === true;
}

const PRICE_LEVELS: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

type ApiPlace = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  priceLevel?: string;
  currentOpeningHours?: {
    openNow?: boolean;
    weekdayDescriptions?: string[];
    periods?: { open?: ApiPoint; close?: ApiPoint }[];
  };
};

type ApiPoint = { day?: number; hour?: number; minute?: number };

function toPeriods(raw: { open?: ApiPoint; close?: ApiPoint }[] | undefined): OpeningPeriod[] | null {
  if (!raw || raw.length === 0) return null;
  const point = (p: ApiPoint | undefined) =>
    p && typeof p.day === "number" ? { day: p.day, minute: (p.hour ?? 0) * 60 + (p.minute ?? 0) } : null;
  const out: OpeningPeriod[] = [];
  for (const r of raw) {
    const open = point(r.open);
    if (open) out.push({ open, close: point(r.close) });
  }
  return out.length ? out : null;
}

function toCandidate(p: ApiPlace): PlaceCandidate | null {
  if (!p.id) return null;
  return {
    google_place_id: p.id,
    name: p.displayName?.text ?? null,
    address: p.formattedAddress ?? null,
    latitude: typeof p.location?.latitude === "number" ? p.location.latitude : null,
    longitude: typeof p.location?.longitude === "number" ? p.location.longitude : null,
  };
}

/** One guarded call: key present, cap not reached, 8 s timeout. Logs no query text. */
async function callPlaces(
  kind: string,
  url: string,
  init: { method: "GET" | "POST"; fieldMask: string; body?: unknown },
  deps: PlacesDeps,
): Promise<PlacesOutcome<unknown>> {
  const apiKey = deps.apiKey ?? process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) return { status: "not_configured" };
  if (!(await (deps.useCall ?? useCallFromDatabase)())) {
    console.info(JSON.stringify({ event: "places_capped", kind }));
    return { status: "capped" };
  }
  const started = Date.now();
  try {
    const res = await (deps.fetch ?? fetch)(url, {
      method: init.method,
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": init.fieldMask,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(8000),
    });
    console.info(JSON.stringify({ event: "places_call", kind, status: res.status, latency_ms: Date.now() - started }));
    if (!res.ok) return { status: "error", error: `Places API HTTP ${res.status}` };
    return { status: "ok", value: await res.json() };
  } catch (e) {
    console.info(JSON.stringify({ event: "places_call", kind, status: "network_error", latency_ms: Date.now() - started }));
    return { status: "error", error: `Places API request failed: ${(e as Error).message}` };
  }
}

/** Text Search for free text; returns up to 3 candidates. */
export async function searchPlaces(query: string, deps: PlacesDeps = {}): Promise<PlacesOutcome<PlaceCandidate[]>> {
  const textQuery = query.trim().slice(0, 300);
  if (!textQuery) return { status: "ok", value: [] };
  const r = await callPlaces("text_search", `${BASE}/places:searchText`, {
    method: "POST",
    fieldMask: SEARCH_FIELDS,
    body: { textQuery, pageSize: 3, languageCode: "en" },
  }, deps);
  if (r.status !== "ok") return r;
  const places = ((r.value as { places?: ApiPlace[] }).places ?? []).slice(0, 3);
  return { status: "ok", value: places.map(toCandidate).filter((c): c is PlaceCandidate => c !== null) };
}

export type FindPlaceInput = { place_name: string | null; location_hint: string | null; author_name: string | null };

/** The query: place name plus the location hint when there is one. Null without a place name. */
export function placeQuery(input: FindPlaceInput): string | null {
  const name = input.place_name?.trim();
  if (!name) return null;
  const hint = input.location_hint?.trim();
  return hint ? `${name} ${hint}` : name;
}

/**
 * Top 3 Google candidates for a saved place. author_name is accepted for future
 * ranking but not used in the query (the brief: name + location hint).
 */
export async function findPlace(input: FindPlaceInput, deps: PlacesDeps = {}): Promise<PlacesOutcome<PlaceCandidate[]>> {
  const query = placeQuery(input);
  if (!query) return { status: "ok", value: [] };
  return searchPlaces(query, deps);
}

/** Coordinates for a place ID (Place Details Essentials). For confirming and the 30-day refresh. */
export async function getPlaceLocation(placeId: string, deps: PlacesDeps = {}): Promise<PlacesOutcome<PlaceCandidate>> {
  const r = await callPlaces("details_location", `${BASE}/places/${encodeURIComponent(placeId)}`, {
    method: "GET",
    fieldMask: LOCATION_FIELDS,
  }, deps);
  if (r.status !== "ok") return r;
  const c = toCandidate(r.value as ApiPlace);
  return c ? { status: "ok", value: c } : { status: "error", error: "Places API returned no place" };
}

const detailsCache = new Map<string, { at: number; value: PlaceDetails }>();

/** Live details for the item screen: address, price level, current opening hours. Never stored; cached in memory 1 hour. */
export async function getPlaceDetails(placeId: string, deps: PlacesDeps = {}): Promise<PlacesOutcome<PlaceDetails>> {
  const now = (deps.now ?? Date.now)();
  const hit = detailsCache.get(placeId);
  if (hit && now - hit.at < DETAILS_TTL_MS) return { status: "ok", value: hit.value };

  const r = await callPlaces("details", `${BASE}/places/${encodeURIComponent(placeId)}`, {
    method: "GET",
    fieldMask: DETAIL_FIELDS,
  }, deps);
  if (r.status !== "ok") return r;
  const p = r.value as ApiPlace;
  const c = toCandidate(p);
  if (!c) return { status: "error", error: "Places API returned no place" };
  const value: PlaceDetails = {
    ...c,
    price_level: p.priceLevel && p.priceLevel in PRICE_LEVELS ? PRICE_LEVELS[p.priceLevel] : null,
    open_now: typeof p.currentOpeningHours?.openNow === "boolean" ? p.currentOpeningHours.openNow : null,
    weekday_descriptions: p.currentOpeningHours?.weekdayDescriptions ?? [],
    periods: toPeriods(p.currentOpeningHours?.periods),
  };
  detailsCache.set(placeId, { at: now, value });
  return { status: "ok", value };
}

/** Tests only. */
export function clearPlaceDetailsCache() {
  detailsCache.clear();
}
