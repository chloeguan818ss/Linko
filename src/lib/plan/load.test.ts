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

const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  place_name: `Place ${id}`,
  title: null,
  summary: `Summary ${id}`,
  subcategory: "food",
  latitude: START.lat + 0.01,
  longitude: START.lng,
  google_place_id: null,
  plan_status: "saved",
  ...over,
});

beforeEach(() => clearPlaceDetailsCache());

describe("loadCandidates", () => {
  it("uses located place saves that are not done, and counts the ones without a location", async () => {
    const r = await loadCandidates(
      db([row("a"), row("b", { plan_status: "done" }), row("c", { plan_status: "dismissed" }), row("d", { latitude: null, longitude: null })]),
      START,
      { apiKey: "" },
    );
    expect(r.candidates.map((c) => c.id)).toEqual(["a"]);
    expect(r.withoutLocation).toBe(1);
    expect(r.candidates[0]).toMatchObject({ name: "Place a", periods: null, address: null });
  });

  it("keeps the nearest places only", async () => {
    const rows = Array.from({ length: MAX_CANDIDATES + 5 }, (_, i) => row(`p${i}`, { latitude: START.lat + 0.001 * (MAX_CANDIDATES + 5 - i) }));
    const r = await loadCandidates(db(rows), START, { apiKey: "" });
    expect(r.candidates).toHaveLength(MAX_CANDIDATES);
    expect(r.candidates[0].id).toBe(`p${MAX_CANDIDATES + 4}`);
  });

  it("adds Google's live name, address, opening hours and price level", async () => {
    const fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: "g1",
          displayName: { text: "Ramen Nagi" },
          formattedAddress: "1 Convoy St",
          location: { latitude: 1, longitude: 2 },
          priceLevel: "PRICE_LEVEL_MODERATE",
          currentOpeningHours: { periods: [{ open: { day: 6, hour: 11, minute: 0 }, close: { day: 6, hour: 21, minute: 30 } }] },
        }),
      ),
    );
    const r = await loadCandidates(db([row("a", { google_place_id: "g1" })]), START, { apiKey: "k", fetch, useCall: async () => true });
    expect(r.candidates[0]).toMatchObject({
      name: "Ramen Nagi",
      address: "1 Convoy St",
      periods: [{ open: { day: 6, minute: 660 }, close: { day: 6, minute: 1290 } }],
      priceLevel: 2,
    });
  });
});
