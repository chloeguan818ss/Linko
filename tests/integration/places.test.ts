import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { processItem } from "@/lib/capture/process-item";
import type { ReadResult } from "@/lib/capture/read-link";
import { confirmLocation, placeCandidatesForItem, refreshPlaces } from "@/lib/place-items";
import type { PlaceCandidate, PlacesDeps, PlacesOutcome } from "@/lib/places";
import { adminClient, createSignedInUser, deleteUser } from "./local-supabase";

const candidate = (n: number): PlaceCandidate => ({
  google_place_id: `ChIJtestplace${n}xx`,
  name: `Kato ${n}`,
  address: `${n} Sawtelle Blvd, Los Angeles, CA`,
  latitude: 34.03 + n / 1000,
  longitude: -118.44 - n / 1000,
});

/** Mocked Places API: fetch returns these places; the cap is unlimited unless told otherwise. */
function placesDeps(places: unknown[], over: Partial<PlacesDeps> = {}) {
  const fetchMock = vi.fn(async (url: string) => {
    const body = String(url).includes(":searchText")
      ? { places }
      : { id: String(url).split("/").pop(), location: { latitude: 40.7, longitude: -74.0 } };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  return { deps: { apiKey: "test", fetch: fetchMock as unknown as typeof fetch, useCall: async () => true, ...over }, fetchMock };
}

const apiShape = (c: PlaceCandidate) => ({
  id: c.google_place_id,
  displayName: { text: c.name },
  formattedAddress: c.address,
  location: { latitude: c.latitude, longitude: c.longitude },
});

describe("places (local Supabase, Places API mocked)", () => {
  const db = adminClient();
  let a: Awaited<ReturnType<typeof createSignedInUser>>;
  let b: Awaited<ReturnType<typeof createSignedInUser>>;

  const readOk = async (): Promise<ReadResult> => ({
    ok: true,
    fields: { source_app: "instagram", resolved_url: "https://www.instagram.com/p/x/", post_id: crypto.randomUUID(), title: "Kato", caption: "Tasting menu", image_url: null, author_name: "eats", author_handle: "eats" },
  });
  const classifyAs = (category: "place" | "learn", place_name: string | null) => async () => ({
    kind: "classified" as const,
    model: "m",
    usedImage: false,
    classification: {
      category, subcategory: category === "place" ? ("food" as const) : ("recipe" as const), topic: "tasting menu",
      place_name, location_hint: "West LA", summary: "Tasting menu spot", search_keywords: ["a", "b", "c", "d", "e"],
      needs_others: null, confidence: 0.9,
    },
  });
  const insert = async (userId: string, over: Record<string, unknown> = {}) =>
    (await db.from("saved_items").insert({ user_id: userId, source_url: "https://www.instagram.com/p/P/", source_app: "instagram", ...over }).select("id").single()).data!.id;
  const get = async (id: string) => (await db.from("saved_items_view").select("*").eq("id", id).single()).data!;

  beforeAll(async () => {
    a = await createSignedInUser("places-a");
    b = await createSignedInUser("places-b");
  });
  afterAll(async () => {
    if (a) await deleteUser(a.id);
    if (b) await deleteUser(b.id);
  });

  it("clean match: stores place id and coordinates of the top candidate, not confirmed, nothing else from Google", async () => {
    const id = await insert(a.id);
    const findPlace = vi.fn(async (): Promise<PlacesOutcome<PlaceCandidate[]>> => ({ status: "ok", value: [candidate(1), candidate(2), candidate(3)] }));
    await processItem(id, { db, readLink: readOk, classify: classifyAs("place", "Kato"), findPlace });
    expect(findPlace).toHaveBeenCalledWith({ place_name: "Kato", location_hint: "West LA", author_name: "eats" });
    const row = await get(id);
    expect(row).toMatchObject({
      capture_status: "ready", google_place_id: "ChIJtestplace1xx", latitude: 34.031, longitude: -118.441,
      location_confirmed: false, address: null, price_level: null, place_name: "Kato", needs_location: false,
    });
    expect(row.place_fetched_at).not.toBeNull();
  });

  it("no results: still ready, location empty, shows as needs a location", async () => {
    const id = await insert(a.id);
    await processItem(id, { db, readLink: readOk, classify: classifyAs("place", "Nowhere Cafe"), findPlace: async () => ({ status: "ok", value: [] }) });
    const row = await get(id);
    expect(row).toMatchObject({ capture_status: "ready", google_place_id: null, latitude: null, needs_location: true });
    expect(row.place_lookup_at).not.toBeNull();
  });

  it("a place with no place_name: Places is not called", async () => {
    const id = await insert(a.id);
    const findPlace = vi.fn();
    await processItem(id, { db, readLink: readOk, classify: classifyAs("place", null), findPlace });
    expect(findPlace).not.toHaveBeenCalled();
    expect(await get(id)).toMatchObject({ capture_status: "ready", needs_location: true });
  });

  it("not a place: Places is not called", async () => {
    const id = await insert(a.id);
    const findPlace = vi.fn();
    await processItem(id, { db, readLink: readOk, classify: classifyAs("learn", "Some Bakery"), findPlace });
    expect(findPlace).not.toHaveBeenCalled();
    expect(await get(id)).toMatchObject({ needs_location: false });
  });

  it("daily cap reached: ready, needs a location, left for the daily job (place_lookup_at null)", async () => {
    const id = await insert(a.id);
    await processItem(id, { db, readLink: readOk, classify: classifyAs("place", "Kato"), findPlace: async () => ({ status: "capped" }) });
    expect(await get(id)).toMatchObject({ capture_status: "ready", needs_location: true, place_lookup_at: null });
  });

  it("use_places_call stops at the daily limit", async () => {
    await db.from("places_api_usage").delete().neq("calls", -1);
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await db.rpc("use_places_call", { daily_limit: 3 })).data);
    expect(results).toEqual([true, true, true, false]);
    const { data } = await a.client.rpc("use_places_call", { daily_limit: 1000 });
    expect(data).toBeNull(); // signed-in users cannot spend the budget
    await db.from("places_api_usage").delete().neq("calls", -1);
  });

  it("confirm-location rejects another member's item and changes nothing", async () => {
    const id = await insert(a.id, { category: "place", place_name: "Kato" });
    const { deps, fetchMock } = placesDeps([]);
    const r = await confirmLocation(b.client, db, id, "ChIJsomeotherplace", deps);
    expect(r).toEqual({ ok: false, status: 404, error: "Not found" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await get(id)).toMatchObject({ google_place_id: null, location_confirmed: false });
  });

  it("confirm-location by the owner stores the place with coordinates from Google and sets location_confirmed", async () => {
    const id = await insert(a.id, { category: "place", place_name: "Kato" });
    const { deps } = placesDeps([]);
    const r = await confirmLocation(a.client, db, id, "ChIJchosenplace01", deps);
    expect(r).toMatchObject({ ok: true, value: { google_place_id: "ChIJchosenplace01", latitude: 40.7, longitude: -74 } });
    expect(await get(id)).toMatchObject({ google_place_id: "ChIJchosenplace01", latitude: 40.7, location_confirmed: true, needs_location: false });
    expect(await confirmLocation(a.client, db, id, "bad id!", deps)).toMatchObject({ ok: false, status: 400 });
  });

  it("a confirmed location is not replaced on reprocess", async () => {
    const id = await insert(a.id, { google_place_id: "ChIJchosenplace02", location_confirmed: true });
    const findPlace = vi.fn();
    await processItem(id, { db, readLink: readOk, classify: classifyAs("place", "Kato"), findPlace });
    expect(findPlace).not.toHaveBeenCalled();
    expect(await get(id)).toMatchObject({ google_place_id: "ChIJchosenplace02", location_confirmed: true });
  });

  it("place-candidates: top 3 for the stored name or a typed query; another member's item is not found", async () => {
    const id = await insert(a.id, { category: "place", place_name: "Kato", location_hint: "West LA" });
    const { deps, fetchMock } = placesDeps([1, 2, 3].map((n) => apiShape(candidate(n))));
    const stored = await placeCandidatesForItem(a.client, id, null, deps);
    expect(stored).toMatchObject({ ok: true, value: [{ google_place_id: "ChIJtestplace1xx" }, {}, {}] });
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).textQuery).toBe("Kato West LA");
    await placeCandidatesForItem(a.client, id, "Kato Restaurant Los Angeles", deps);
    expect(JSON.parse((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as string).textQuery).toBe("Kato Restaurant Los Angeles");
    expect(await placeCandidatesForItem(b.client, id, null, deps)).toEqual({ ok: false, status: 404, error: "Not found" });
    expect(await placeCandidatesForItem(a.client, id, null, placesDeps([], { useCall: async () => false }).deps)).toMatchObject({ ok: false, status: 503 });
  });

  it("daily job: refreshes coordinates near 30 days, deletes those past 30 days when it cannot refresh", async () => {
    const day = 24 * 60 * 60 * 1000;
    const near = await insert(a.id, { google_place_id: "ChIJrefreshme0001", latitude: 1, longitude: 1, place_fetched_at: new Date(Date.now() - 26 * day).toISOString() });
    const { deps } = placesDeps([]);
    await refreshPlaces(db, deps);
    expect(await get(near)).toMatchObject({ latitude: 40.7, longitude: -74 });

    const old = await insert(a.id, { google_place_id: "ChIJtooold0000001", latitude: 1, longitude: 1, place_fetched_at: new Date(Date.now() - 31 * day).toISOString() });
    const r = await refreshPlaces(db, placesDeps([], { useCall: async () => false }).deps);
    expect(r.stoppedBy).toBe("capped");
    expect(await get(old)).toMatchObject({ google_place_id: "ChIJtooold0000001", latitude: null, longitude: null, place_fetched_at: null });
  });
});
