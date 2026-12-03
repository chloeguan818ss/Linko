import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { clearPlaceDetailsCache } from "@/lib/places";
import { loadCandidates, MAX_CANDIDATES } from "./load";

const START = { lat: 32.8245, lng: -117.155 };

function db(rows: Record<string, unknown>[]) {
  const eq = vi.fn(async () => ({ data: rows, error: null }));
  return { from: vi.fn(() => ({ select: vi.fn(() => ({ eq })) })) } as never;
}

/** One item_places row with its save (the shape the query returns). */
const row = (id: string, over: Record<string, unknown> = {}, item: Record<string, unknown> = {}) => ({
  id,
  saved_item_id: `item-${id}`,
  name: `Place ${id}`,
  activity: null,
  latitude: START.lat + 0.01,
  longitude: START.lng,
  google_place_id: null,
  ...over,
  saved_items: { summary: `Summary ${id}`, subcategory: "food", plan_status: "saved", ...item },
});

beforeEach(() => clearPlaceDetailsCache());

describe("loadCandidates", () => {
  it("uses located place saves that are not done, and counts the ones without a location", async () => {
    const r = await loadCandidates(
      db([row("a"), row("b", {}, { plan_status: "done" }), row("c", {}, { plan_status: "dismissed" }), row("d", { latitude: null, longitude: null })]),
      START,
      { apiKey: "" },
    );
    expect(r.candidates.map((c) => c.id)).toEqual(["a"]);
    expect(r.withoutLocation).toBe(1);
    expect(r.candidates[0]).toMatchObject({ name: "Place a", item_id: "item-a", periods: null, address: null });
  });

  it("plans each place of a save with several places, and names an activity with its venue", async () => {
    const r = await loadCandidates(
      db([
        row("a1", { saved_item_id: "list" }),
        row("a2", { saved_item_id: "list", latitude: START.lat + 0.02 }),
        row("m", { name: "Balboa Park", activity: "December Nights" }),
      ]),
      START,
      { apiKey: "" },
    );
    expect(r.candidates.map((c) => [c.id, c.item_id])).toEqual([
      ["a1", "list"],
      ["m", "item-m"],
      ["a2", "list"],
    ]);
    expect(r.candidates.find((c) => c.id === "m")!.name).toBe("December Nights (Balboa Park)");
  });

  it("keeps the nearest places only", async () => {
    const rows = Array.from({ length: MAX_CANDIDATES + 5 }, (_, i) => row(`p${i}`, { latitude: START.lat + 0.001 * (MAX_CANDIDATES + 5 - i) }));
    const r = await loadCandidates(db(rows), START, { apiKey: "" });
    expect(r.candidates).toHaveLength(MAX_CANDIDATES);
    expect(r.candidates[0].id).toBe(`p${MAX_CANDIDATES + 4}`);
  });

  it("adds Google's live name, address and opening hours", async () => {
    const fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: "g1",
          displayName: { text: "Ramen Nagi" },
          formattedAddress: "1 Convoy St",
          location: { latitude: 1, longitude: 2 },
          currentOpeningHours: { periods: [{ open: { day: 6, hour: 11, minute: 0 }, close: { day: 6, hour: 21, minute: 30 } }] },
        }),
      ),
    );
    const r = await loadCandidates(db([row("a", { google_place_id: "g1" })]), START, { apiKey: "k", fetch, useCall: async () => true });
    expect(r.candidates[0]).toMatchObject({
      name: "Ramen Nagi",
      address: "1 Convoy St",
      periods: [{ open: { day: 6, minute: 660 }, close: { day: 6, minute: 1290 } }],
    });
  });
});
