import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { processItem } from "@/lib/capture/process-item";
import type { ReadResult } from "@/lib/capture/read-link";
import { addPlace, confirmPlace, placeCandidatesForItem, placeDetailsForPlace, refreshPlaces } from "@/lib/place-items";
import type { ExtractedPlace } from "@/lib/ai/schema";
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
  const pl = (name: string, over: Partial<ExtractedPlace> = {}): ExtractedPlace => ({ name, activity: null, when: null, location_hint: null, ...over });
  const classifyAs = (category: "place" | "learn", placeNames: (string | ExtractedPlace)[]) => async () => {
    const places = placeNames.map((p) => (typeof p === "string" ? pl(p) : p));
    return {
      kind: "classified" as const,
      model: "m",
      usedImage: false,
      classification: {
        category, subcategory: category === "place" ? ("food" as const) : ("recipe" as const), topic: "tasting menu",
        places, place_name: places[0]?.name ?? null, location_hint: "West LA", summary: "Tasting menu spot", search_keywords: ["a", "b", "c", "d", "e"],
        needs_others: null, confidence: 0.9,
      },
    };
  };
  const insert = async (userId: string, over: Record<string, unknown> = {}) =>
    (await db.from("saved_items").insert({ user_id: userId, source_url: "https://www.instagram.com/p/P/", source_app: "instagram", ...over }).select("id").single()).data!.id;
  /** A place row as the server would write it (user_id is set from the save by a trigger). */
  const addRow = async (itemId: string, over: Record<string, unknown> = {}) =>
    (await db.from("item_places").insert({ saved_item_id: itemId, user_id: a.id, name: "Kato", ...over }).select("id").single()).data!.id;
  const get = async (id: string) => (await db.from("saved_items_view").select("*").eq("id", id).single()).data!;
  const places = async (id: string) => (await db.from("item_places").select("*").eq("saved_item_id", id).order("position")).data!;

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
    await processItem(id, { db, readLink: readOk, classify: classifyAs("place", ["Kato"]), findPlace });
    expect(findPlace).toHaveBeenCalledWith({ place_name: "Kato", location_hint: "West LA", author_name: "eats" });
    const row = await get(id);
    expect(row).toMatchObject({
      capture_status: "ready", google_place_id: "ChIJtestplace1xx", latitude: 34.031, longitude: -118.441,
      location_confirmed: false, address: null, price_level: null, place_name: "Kato", needs_location: false, place_count: 1,
    });
    expect(row.place_fetched_at).not.toBeNull();
    const [p] = await places(id);
    expect(p).toMatchObject({ name: "Kato", added_by: "ai", google_place_id: "ChIJtestplace1xx", location_confirmed: false, user_id: a.id });
  });

  it("several places and an activity in one post: each is stored and looked up on its own", async () => {
    const id = await insert(a.id);
    const findPlace = vi.fn(async (q: { place_name: string | null }): Promise<PlacesOutcome<PlaceCandidate[]>> =>
      q.place_name === "Nowhere Cafe" ? { status: "ok", value: [] } : { status: "ok", value: [candidate(q.place_name === "Kato" ? 1 : 2)] },
    );
    await processItem(id, {
      db,
      readLink: readOk,
      classify: classifyAs("place", ["Kato", pl("Balboa Park", { activity: "December Nights", when: "Dec 5-6, 5-11 pm", location_hint: "San Diego" }), "Nowhere Cafe"]),
      findPlace,
    });
    expect(findPlace).toHaveBeenCalledTimes(3);
    expect(findPlace).toHaveBeenCalledWith({ place_name: "Balboa Park", location_hint: "San Diego", author_name: "eats" });
    const rows = await places(id);
    expect(rows.map((r) => [r.position, r.name, r.activity, r.when_text, r.google_place_id])).toEqual([
      [0, "Kato", null, null, "ChIJtestplace1xx"],
      [1, "Balboa Park", "December Nights", "Dec 5-6, 5-11 pm", "ChIJtestplace2xx"],
      [2, "Nowhere Cafe", null, null, null],
    ]);
    // saved_items keeps a copy of the first place; search finds the save by any place.
    expect(await get(id)).toMatchObject({ place_name: "Kato", google_place_id: "ChIJtestplace1xx", place_count: 3, needs_location: true });
    const { data: found } = await a.client.rpc("search_saved_items", { q: "december nights" }).select("id");
    expect(found!.map((r) => r.id)).toContain(id);
  });

  it("no results: still ready, location empty, shows as needs a location", async () => {
    const id = await insert(a.id);
    await processItem(id, { db, readLink: readOk, classify: classifyAs("place", ["Nowhere Cafe"]), findPlace: async () => ({ status: "ok", value: [] }) });
    const row = await get(id);
    expect(row).toMatchObject({ capture_status: "ready", google_place_id: null, latitude: null, needs_location: true });
    expect((await places(id))[0].place_lookup_at).not.toBeNull();
  });

  it("a place save with no named place: Places is not called", async () => {
    const id = await insert(a.id);
    const findPlace = vi.fn();
    await processItem(id, { db, readLink: readOk, classify: classifyAs("place", []), findPlace });
    expect(findPlace).not.toHaveBeenCalled();
    expect(await get(id)).toMatchObject({ capture_status: "ready", needs_location: true, place_count: 0, place_name: null });
  });

  it("not a place: places are kept but Places is not called", async () => {
    const id = await insert(a.id);
    const findPlace = vi.fn();
    await processItem(id, { db, readLink: readOk, classify: classifyAs("learn", ["Some Bakery"]), findPlace });
    expect(findPlace).not.toHaveBeenCalled();
    expect(await get(id)).toMatchObject({ needs_location: false, place_count: 1 });
  });

  it("daily cap reached: ready, needs a location, left for the daily job (place_lookup_at null)", async () => {
    const id = await insert(a.id);
    await processItem(id, { db, readLink: readOk, classify: classifyAs("place", ["Kato"]), findPlace: async () => ({ status: "capped" }) });
    expect(await get(id)).toMatchObject({ capture_status: "ready", needs_location: true, place_lookup_at: null });
    expect((await places(id))[0].place_lookup_at).toBeNull();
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

  it("Confirm location (no place id) accepts the match without calling Google; Change location stores the picked place", async () => {
    const id = await insert(a.id, { category: "place" });
    const pid = await addRow(id, { google_place_id: "ChIJmatchedplace1", latitude: 1, longitude: 2 });
    const { deps, fetchMock } = placesDeps([]);

    const confirmed = await confirmPlace(a.client, db, id, pid, null, deps);
    expect(confirmed).toMatchObject({ ok: true, value: { google_place_id: "ChIJmatchedplace1", latitude: 1, longitude: 2, location_confirmed: true } });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await get(id)).toMatchObject({ google_place_id: "ChIJmatchedplace1", location_confirmed: true });

    const changed = await confirmPlace(a.client, db, id, pid, "ChIJchosenplace01", deps);
    expect(changed).toMatchObject({ ok: true, value: { google_place_id: "ChIJchosenplace01", latitude: 40.7, longitude: -74 } });
    expect(await get(id)).toMatchObject({ google_place_id: "ChIJchosenplace01", latitude: 40.7, location_confirmed: true, needs_location: false });
    expect(await confirmPlace(a.client, db, id, pid, "bad id!", deps)).toMatchObject({ ok: false, status: 400 });

    const unmatched = await addRow(id, { name: "Mystery", position: 1 });
    expect(await confirmPlace(a.client, db, id, unmatched, null, deps)).toMatchObject({ ok: false, status: 400 });
  });

  it("confirm and details reject another member's place and change nothing", async () => {
    const id = await insert(a.id, { category: "place" });
    const pid = await addRow(id, { google_place_id: "ChIJmatchedplace2" });
    const { deps, fetchMock } = placesDeps([]);
    expect(await confirmPlace(b.client, db, id, pid, "ChIJsomeotherplace", deps)).toEqual({ ok: false, status: 404, error: "Not found" });
    expect(await confirmPlace(b.client, db, id, pid, null, deps)).toEqual({ ok: false, status: 404, error: "Not found" });
    expect(await placeDetailsForPlace(b.client, id, pid, deps)).toEqual({ ok: false, status: 404, error: "Not found" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await places(id))[0]).toMatchObject({ google_place_id: "ChIJmatchedplace2", location_confirmed: false });
  });

  it("Add a place: the owner adds a confirmed place with their own name, activity and time; others cannot", async () => {
    const id = await insert(a.id, { category: "place" });
    await addRow(id, { name: "Kato" });
    const { deps } = placesDeps([]);
    const r = await addPlace(a.client, db, id, { google_place_id: "ChIJaddedplace001", name: " Balboa Park ", activity: "December Nights", when: "Fri 5 pm" }, deps);
    expect(r).toMatchObject({ ok: true, value: { google_place_id: "ChIJaddedplace001", latitude: 40.7, location_confirmed: true } });
    const rows = await places(id);
    expect(rows[1]).toMatchObject({ position: 1, name: "Balboa Park", activity: "December Nights", when_text: "Fri 5 pm", added_by: "member", location_confirmed: true, user_id: a.id });
    expect(await addPlace(b.client, db, id, { google_place_id: "ChIJaddedplace002", name: "X" }, deps)).toEqual({ ok: false, status: 404, error: "Not found" });
    expect(await addPlace(a.client, db, id, { google_place_id: "ChIJaddedplace002", name: " " }, deps)).toMatchObject({ ok: false, status: 400 });
  });

  it("reprocess keeps places the member confirmed or added, and replaces the AI's other places", async () => {
    const id = await insert(a.id);
    await addRow(id, { name: "Kato", google_place_id: "ChIJchosenplace02", location_confirmed: true, added_by: "ai" });
    await addRow(id, { name: "Old AI guess", position: 1, added_by: "ai" });
    await addRow(id, { name: "My spot", position: 2, added_by: "member", google_place_id: "ChIJmemberspot01", location_confirmed: true });
    const findPlace = vi.fn(async (): Promise<PlacesOutcome<PlaceCandidate[]>> => ({ status: "ok", value: [candidate(5)] }));
    await processItem(id, { db, readLink: readOk, classify: classifyAs("place", ["kato", "New Place"]), findPlace });
    expect(findPlace).toHaveBeenCalledTimes(1);
    expect(findPlace).toHaveBeenCalledWith(expect.objectContaining({ place_name: "New Place" }));
    expect((await places(id)).map((r) => [r.name, r.google_place_id, r.location_confirmed])).toEqual([
      ["Kato", "ChIJchosenplace02", true],
      ["My spot", "ChIJmemberspot01", true],
      ["New Place", "ChIJtestplace5xx", false],
    ]);
    expect(await get(id)).toMatchObject({ google_place_id: "ChIJchosenplace02", location_confirmed: true });
  });

  it("place-candidates: top 3 for a place's stored name or a typed query (Maps links read); another member's item is not found", async () => {
    const id = await insert(a.id, { category: "place", location_hint: "West LA" });
    const pid = await addRow(id, { name: "Kato" });
    const { deps, fetchMock } = placesDeps([1, 2, 3].map((n) => apiShape(candidate(n))));
    const body = (i: number) => JSON.parse((fetchMock.mock.calls[i] as unknown as [string, RequestInit])[1].body as string).textQuery;
    const stored = await placeCandidatesForItem(a.client, id, pid, null, deps);
    expect(stored).toMatchObject({ ok: true, value: { query: "Kato", candidates: [{ google_place_id: "ChIJtestplace1xx" }, {}, {}] } });
    expect(body(0)).toBe("Kato West LA");
    await placeCandidatesForItem(a.client, id, pid, "Kato Restaurant\nLos Angeles", deps);
    expect(body(1)).toBe("Kato Restaurant Los Angeles");
    const resolveShortLink = vi.fn(async () => "https://www.google.com/maps/place/Kato+Restaurant/@34,-118,17z");
    const fromLink = await placeCandidatesForItem(a.client, id, null, "https://maps.app.goo.gl/AbC123", { ...deps, resolveShortLink });
    expect(fromLink).toMatchObject({ ok: true, value: { query: "Kato Restaurant" } });
    expect(body(2)).toBe("Kato Restaurant");
    expect(await placeCandidatesForItem(b.client, id, pid, null, deps)).toEqual({ ok: false, status: 404, error: "Not found" });
    expect(await placeCandidatesForItem(a.client, id, pid, null, placesDeps([], { useCall: async () => false }).deps)).toMatchObject({ ok: false, status: 503 });
  });

  it("members can edit a place's text and delete it, but not insert places or set locations", async () => {
    const id = await insert(a.id, { category: "place" });
    const pid = await addRow(id, { name: "Kato" });
    expect((await a.client.from("item_places").update({ name: "Kato Sawtelle", activity: "Tasting", when_text: "Fri" }).eq("id", pid)).error).toBeNull();
    expect(await get(id)).toMatchObject({ place_name: "Kato Sawtelle" });
    expect((await a.client.from("item_places").update({ google_place_id: "ChIJforged000001", location_confirmed: true }).eq("id", pid)).error).not.toBeNull();
    expect((await a.client.from("item_places").insert({ saved_item_id: id, user_id: a.id, name: "Forged" })).error).not.toBeNull();
    expect((await b.client.from("item_places").select("id").eq("id", pid)).data).toEqual([]);
    await b.client.from("item_places").delete().eq("id", pid);
    expect(await places(id)).toHaveLength(1);
    expect((await a.client.from("item_places").delete().eq("id", pid)).error).toBeNull();
    expect(await get(id)).toMatchObject({ place_name: null, place_count: 0, needs_location: true });
  });

  it("daily job: refreshes coordinates near 30 days, deletes those past 30 days when it cannot refresh, retries capped lookups", async () => {
    const day = 24 * 60 * 60 * 1000;
    const nearItem = await insert(a.id);
    const near = await addRow(nearItem, { google_place_id: "ChIJrefreshme0001", latitude: 1, longitude: 1, place_fetched_at: new Date(Date.now() - 26 * day).toISOString() });
    const missingItem = await insert(a.id, { category: "place" });
    const missing = await addRow(missingItem, { name: "Kato" });
    const { deps } = placesDeps([apiShape(candidate(7))]);
    await refreshPlaces(db, deps);
    expect((await db.from("item_places").select("latitude, longitude").eq("id", near).single()).data).toEqual({ latitude: 40.7, longitude: -74 });
    expect(await get(nearItem)).toMatchObject({ latitude: 40.7 });
    expect((await db.from("item_places").select("google_place_id").eq("id", missing).single()).data).toEqual({ google_place_id: "ChIJtestplace7xx" });

    const oldItem = await insert(a.id);
    const old = await addRow(oldItem, { google_place_id: "ChIJtooold0000001", latitude: 1, longitude: 1, place_fetched_at: new Date(Date.now() - 31 * day).toISOString() });
    const r = await refreshPlaces(db, placesDeps([], { useCall: async () => false }).deps);
    expect(r.stoppedBy).toBe("capped");
    expect((await db.from("item_places").select("google_place_id, latitude, longitude, place_fetched_at").eq("id", old).single()).data).toEqual({
      google_place_id: "ChIJtooold0000001", latitude: null, longitude: null, place_fetched_at: null,
    });
    expect(await get(oldItem)).toMatchObject({ latitude: null });
  });
});
