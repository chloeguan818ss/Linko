import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearPlaceDetailsCache, findPlace, getPlaceDetails, getPlaceLocation, placeQuery, type PlacesDeps } from "./places";

const apiPlace = (n: number) => ({
  id: `ChIJplace${n}xxxxxx`,
  displayName: { text: `Place ${n}`, languageCode: "en" },
  formattedAddress: `${n} Main St, Los Angeles, CA`,
  location: { latitude: 34 + n / 100, longitude: -118 - n / 100 },
});

function mockFetch(body: unknown, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
}

function deps(fetchImpl: ReturnType<typeof mockFetch>, over: Partial<PlacesDeps> = {}): PlacesDeps {
  return { apiKey: "test-key", fetch: fetchImpl as unknown as typeof fetch, useCall: async () => true, ...over };
}

const input = { place_name: "Kato", location_hint: "West LA", author_name: "Sawtelle Eats" };

describe("placeQuery", () => {
  it("is the place name plus the location hint when there is one", () => {
    expect(placeQuery(input)).toBe("Kato West LA");
    expect(placeQuery({ ...input, location_hint: null })).toBe("Kato");
    expect(placeQuery({ ...input, place_name: "  " })).toBeNull();
  });
});

describe("findPlace", () => {
  it("clean match: calls Text Search with the Pro field mask and returns the top 3", async () => {
    const f = mockFetch({ places: [apiPlace(1), apiPlace(2), apiPlace(3), apiPlace(4)] });
    const r = await findPlace(input, deps(f));
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.value).toHaveLength(3);
    expect(r.value[0]).toEqual({
      google_place_id: "ChIJplace1xxxxxx",
      name: "Place 1",
      address: "1 Main St, Los Angeles, CA",
      latitude: 34.01,
      longitude: -118.01,
    });

    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://places.googleapis.com/v1/places:searchText");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-Goog-Api-Key"]).toBe("test-key");
    expect(headers["X-Goog-FieldMask"]).toBe("places.id,places.displayName,places.formattedAddress,places.location");
    expect(headers["X-Goog-FieldMask"]).not.toContain("priceLevel"); // would move every search to the Enterprise SKU
    expect(JSON.parse(init.body as string)).toEqual({ textQuery: "Kato West LA", pageSize: 3, languageCode: "en" });
  });

  it("no results: an empty list", async () => {
    const r = await findPlace(input, deps(mockFetch({})));
    expect(r).toEqual({ status: "ok", value: [] });
  });

  it("no place_name: no call at all", async () => {
    const f = mockFetch({ places: [apiPlace(1)] });
    const useCall = vi.fn(async () => true);
    const r = await findPlace({ ...input, place_name: null }, deps(f, { useCall }));
    expect(r).toEqual({ status: "ok", value: [] });
    expect(f).not.toHaveBeenCalled();
    expect(useCall).not.toHaveBeenCalled();
  });

  it("daily cap reached: capped, no call", async () => {
    const f = mockFetch({ places: [apiPlace(1)] });
    const r = await findPlace(input, deps(f, { useCall: async () => false }));
    expect(r).toEqual({ status: "capped" });
    expect(f).not.toHaveBeenCalled();
  });

  it("no API key: not_configured, no call", async () => {
    const f = mockFetch({});
    const prev = process.env.GOOGLE_PLACES_API_KEY;
    delete process.env.GOOGLE_PLACES_API_KEY;
    const r = await findPlace(input, deps(f, { apiKey: undefined }));
    process.env.GOOGLE_PLACES_API_KEY = prev;
    expect(r).toEqual({ status: "not_configured" });
    expect(f).not.toHaveBeenCalled();
  });

  it("HTTP error and network error: error, never a throw", async () => {
    expect(await findPlace(input, deps(mockFetch({ error: {} }, 403)))).toEqual({ status: "error", error: "Places API HTTP 403" });
    const broken = vi.fn(async () => {
      throw new Error("ECONNRESET");
    });
    const r = await findPlace(input, deps(broken as unknown as ReturnType<typeof mockFetch>));
    expect(r.status).toBe("error");
  });
});

describe("getPlaceLocation", () => {
  it("asks Place Details for id and location only (Essentials SKU)", async () => {
    const f = mockFetch(apiPlace(5));
    const r = await getPlaceLocation("ChIJplace5xxxxxx", deps(f));
    expect(r).toMatchObject({ status: "ok", value: { latitude: 34.05, longitude: -118.05 } });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://places.googleapis.com/v1/places/ChIJplace5xxxxxx");
    expect((init.headers as Record<string, string>)["X-Goog-FieldMask"]).toBe("id,location");
  });
});

describe("getPlaceDetails", () => {
  beforeEach(() => clearPlaceDetailsCache());
  const details = {
    ...apiPlace(7),
    priceLevel: "PRICE_LEVEL_MODERATE",
    currentOpeningHours: { openNow: true, weekdayDescriptions: ["Monday: 11:00 AM – 9:00 PM"] },
  };

  it("returns live hours and price level", async () => {
    const r = await getPlaceDetails("ChIJplace7xxxxxx", deps(mockFetch(details)));
    expect(r).toMatchObject({
      status: "ok",
      value: { price_level: 2, open_now: true, weekday_descriptions: ["Monday: 11:00 AM – 9:00 PM"], address: "7 Main St, Los Angeles, CA" },
    });
  });

  it("caches in memory for an hour", async () => {
    let t = 1_000_000;
    const f = mockFetch(details);
    const d = deps(f, { now: () => t });
    await getPlaceDetails("ChIJplace7xxxxxx", d);
    t += 59 * 60 * 1000;
    await getPlaceDetails("ChIJplace7xxxxxx", d);
    expect(f).toHaveBeenCalledTimes(1);
    t += 2 * 60 * 1000;
    await getPlaceDetails("ChIJplace7xxxxxx", d);
    expect(f).toHaveBeenCalledTimes(2);
  });
});
