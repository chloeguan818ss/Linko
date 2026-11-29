// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SaveCardData, SavesSource } from "@/lib/saves";
import { SavesScreen } from "./saves-screen";

afterEach(cleanup);

const card = (over: Partial<SaveCardData>): SaveCardData => ({
  id: crypto.randomUUID(),
  saved_at: new Date().toISOString(),
  source_app: "instagram",
  source_url: "https://www.instagram.com/p/x/",
  title: null,
  summary: null,
  image_url: null,
  category: "place",
  subcategory: "food",
  topic: null,
  place_name: null,
  effective_status: "ready",
  plan_status: "saved",
  location_confirmed: false,
  needs_location: true,
  latitude: null,
  longitude: null,
  google_place_id: null,
  ...over,
});

const bakery = card({ summary: "Bakery on Convoy St known for crackly cream puffs", place_name: "Puff Theory Bakery" });
const recipe = card({ summary: "Easy Hainanese chicken rice", category: "learn", subcategory: "recipe", topic: "chicken rice", source_app: "tiktok" });
const stuck = card({ summary: null, title: null, category: null, effective_status: "needs_input", source_app: "tiktok" });

function source(all: SaveCardData[], results: Record<string, SaveCardData[]> = {}): SavesSource & { search: ReturnType<typeof vi.fn> } {
  return {
    list: vi.fn(async () => all),
    search: vi.fn(async (q: string) => results[q] ?? []),
  };
}

describe("Saves screen search", () => {
  it("searches as the member types and shows the matching save", async () => {
    const src = source([bakery, recipe], { "cream pu": [bakery] });
    render(<SavesScreen source={src} />);
    expect(await screen.findByText(recipe.summary!)).toBeTruthy();

    await userEvent.type(screen.getByLabelText("Search your saves"), "cream pu");
    await waitFor(() => expect(src.search).toHaveBeenLastCalledWith("cream pu"));
    await waitFor(() => expect(screen.queryByText(recipe.summary!)).toBeNull());
    expect(screen.getByText(bakery.summary!)).toBeTruthy();
    expect(screen.getByText("Results")).toBeTruthy();
    // debounced: not one search per keystroke
    expect(src.search.mock.calls.length).toBeLessThan("cream pu".length);
  });

  it('shows "No saves found. Try another keyword." when nothing matches', async () => {
    const src = source([bakery]);
    render(<SavesScreen source={src} />);
    await screen.findByText(bakery.summary!);
    await userEvent.type(screen.getByLabelText("Search your saves"), "snorkeling");
    expect(await screen.findByText("No saves found. Try another keyword.")).toBeTruthy();
  });

  it("clearing the search shows Recent saves again", async () => {
    const src = source([bakery, recipe], { cream: [bakery] });
    render(<SavesScreen source={src} />);
    const box = await screen.findByLabelText("Search your saves");
    await userEvent.type(box, "cream");
    await waitFor(() => expect(screen.queryByText(recipe.summary!)).toBeNull());
    await userEvent.clear(box);
    expect(await screen.findByText(recipe.summary!)).toBeTruthy();
    expect(screen.getByText("Recent saves")).toBeTruthy();
  });

  it("filters, badges needs-input saves, and tells a new member how to add a post", async () => {
    const src = source([bakery, recipe, stuck]);
    render(<SavesScreen source={src} />);
    await screen.findByText(bakery.summary!);
    expect(screen.getByText("Needs input", { selector: "span" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Things to Learn" }));
    expect(screen.queryByText(bakery.summary!)).toBeNull();
    expect(screen.getByText(recipe.summary!)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Needs input" }));
    expect(screen.getByText("TikTok post")).toBeTruthy();
    cleanup();

    render(<SavesScreen source={source([])} />);
    expect(await screen.findByText("No saves yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Set up the Shortcut" }).getAttribute("href")).toBe("/setup");
  });

  it("shows a skeleton for processing saves and refreshes until they are done", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const processing = card({ effective_status: "processing" });
    const list = vi.fn().mockResolvedValueOnce([processing]).mockResolvedValue([{ ...processing, effective_status: "ready", summary: "Now sorted" }]);
    render(<SavesScreen source={{ list, search: vi.fn() }} />);
    expect(await screen.findByTestId("skeleton-card")).toBeTruthy();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await screen.findByText("Now sorted")).toBeTruthy();
    vi.useRealTimers();
  });

  it("has an error state with retry", async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue([bakery]);
    render(<SavesScreen source={{ list, search: vi.fn() }} />);
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText(bakery.summary!)).toBeTruthy();
  });
});
