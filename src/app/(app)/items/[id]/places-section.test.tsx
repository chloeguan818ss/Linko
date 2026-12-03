// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const supabaseDelete = vi.fn();
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ from: () => ({ delete: () => ({ eq: async (...a: unknown[]) => (supabaseDelete(...a), { error: null }) }) }) }),
}));

import { locationState, PlacesSection, type ItemPlace } from "./place-section";

const place = (over: Partial<ItemPlace> = {}): ItemPlace => ({
  id: "p1",
  name: "Puff Theory",
  activity: null,
  when_text: null,
  google_place_id: "ChIJpufftheory",
  location_confirmed: false,
  ...over,
});

type Call = { url: string; init?: RequestInit };
let calls: Call[];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function mockFetch(handler: (url: string, init?: RequestInit) => Response) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return handler(url, init);
    }),
  );
}

const candidates = { ok: true, query: "Puff Theory", candidates: [{ google_place_id: "ChIJother", name: "Puff Theory Convoy", address: "4700 Convoy St" }] };

beforeEach(() => {
  refresh.mockClear();
  mockFetch((url) => {
    if (url.endsWith("/details")) return json({ ok: true, place: { address: "4700 Convoy St", open_now: true, weekday_descriptions: [] } });
    if (url.includes("place-candidates")) return json(candidates);
    return json({ ok: true, place: {} });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Places on a save", () => {
  it("Confirm location accepts Linko's match in one tap (no search)", async () => {
    render(<PlacesSection itemId="item1" places={[place()]} />);
    expect(screen.getByText("Linko found this location. Is it right?")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Confirm location" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const confirm = calls.find((c) => c.url === "/api/items/item1/places/p1/confirm")!;
    expect(confirm.init?.method).toBe("POST");
    expect(JSON.parse(String(confirm.init?.body))).toEqual({});
    expect(calls.some((c) => c.url.includes("place-candidates"))).toBe(false);
    expect(screen.queryByLabelText("Place name, address or Google Maps link")).toBeNull();
  });

  it("Change location opens the search and saves the picked place", async () => {
    render(<PlacesSection itemId="item1" places={[place()]} />);
    await userEvent.click(screen.getByRole("button", { name: "Change location" }));
    expect(screen.getByLabelText("Place name, address or Google Maps link")).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: /Puff Theory Convoy/ }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const confirm = calls.find((c) => c.url === "/api/items/item1/places/p1/confirm")!;
    expect(JSON.parse(String(confirm.init?.body))).toEqual({ google_place_id: "ChIJother" });
  });

  it("the two buttons do different things, and a confirmed place shows Directions", () => {
    render(<PlacesSection itemId="item1" places={[place({ location_confirmed: true }), place({ id: "p2", name: "Mystery spot", google_place_id: null })]} />);
    const [confirmed, none] = screen.getAllByTestId("place-card");
    expect(within(confirmed).getByRole("link", { name: "Directions" })).toBeTruthy();
    expect(within(confirmed).queryByRole("button", { name: "Confirm location" })).toBeNull();
    expect(within(none).getByRole("button", { name: "Find location" })).toBeTruthy();
    expect(within(none).queryByRole("link", { name: "Directions" })).toBeNull();
    expect(locationState({ google_place_id: "x", location_confirmed: false })).toBe("matched");
  });

  it("shows several places, with an activity's name and time", () => {
    render(
      <PlacesSection
        itemId="item1"
        places={[place(), place({ id: "p2", name: "Balboa Park", activity: "December Nights", when_text: "Dec 5-6, 5-11 pm" })]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Places (2)" })).toBeTruthy();
    const event = screen.getByRole("article", { name: "December Nights at Balboa Park" });
    expect(within(event).getByText("December Nights")).toBeTruthy();
    expect(within(event).getByText("When: Dec 5-6, 5-11 pm")).toBeTruthy();
  });

  it("pasting into the search box works, and a pasted Maps link is sent as typed", async () => {
    render(<PlacesSection itemId="item1" places={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "+ Add a place" }));
    const box = screen.getByLabelText("Place name, address or Google Maps link");
    await userEvent.click(box);
    await userEvent.paste("Pho Ca Dao\nhttps://maps.app.goo.gl/AbC");
    expect((box as HTMLInputElement).value).toContain("Pho Ca Dao");
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    const search = await waitFor(() => calls.find((c) => c.url === "/api/items/item1/place-candidates")!);
    expect(JSON.parse(String(search.init?.body)).q).toContain("maps.app.goo.gl");
  });

  it("the Paste button reads the clipboard and searches", async () => {
    Object.defineProperty(navigator, "clipboard", { value: { readText: async () => "Sunset Cliffs" }, configurable: true });
    render(<PlacesSection itemId="item1" places={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "+ Add a place" }));
    await userEvent.click(await screen.findByRole("button", { name: "Paste" }));
    expect((screen.getByLabelText("Place name, address or Google Maps link") as HTMLInputElement).value).toBe("Sunset Cliffs");
    await waitFor(() => expect(calls.some((c) => c.url === "/api/items/item1/place-candidates")).toBe(true));
  });

  it("adds a place from the post with the member's name, activity and time", async () => {
    render(<PlacesSection itemId="item1" places={[place()]} />);
    await userEvent.click(screen.getByRole("button", { name: "+ Add a place" }));
    await userEvent.type(screen.getByLabelText("Place name, address or Google Maps link"), "Puff Theory");
    await userEvent.type(screen.getByLabelText("Activity (optional)"), "Cream puff class");
    await userEvent.type(screen.getByLabelText("Date or time (optional)"), "Sun 2 pm");
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    await userEvent.click(await screen.findByRole("button", { name: /Puff Theory Convoy/ }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const add = calls.find((c) => c.url === "/api/items/item1/places")!;
    expect(JSON.parse(String(add.init?.body))).toEqual({ google_place_id: "ChIJother", name: "Puff Theory", activity: "Cream puff class", when: "Sun 2 pm" });
  });
});
