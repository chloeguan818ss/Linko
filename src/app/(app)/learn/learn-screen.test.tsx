// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SaveCardData } from "@/lib/saves";

const update = vi.fn();
let rows: SaveCardData[] = [];
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => {
    const q = {
      select: () => q,
      eq: (col: string, val: string) => (col === "id" ? Promise.resolve({ error: null, val }) : q),
      order: async () => ({ data: rows, error: null }),
      update: (patch: unknown) => {
        update(patch);
        return q;
      },
    };
    return { from: () => q };
  },
}));

import { LearnScreen } from "./learn-screen";

afterEach(() => {
  cleanup();
  update.mockReset();
});

const card = (over: Partial<SaveCardData>): SaveCardData => ({
  id: crypto.randomUUID(),
  saved_at: new Date().toISOString(),
  source_app: "instagram",
  source_url: "https://www.instagram.com/p/x/",
  title: null,
  summary: null,
  image_url: null,
  category: "learn",
  subcategory: "recipe",
  topic: null,
  place_name: null,
  effective_status: "ready",
  plan_status: "saved",
  location_confirmed: false,
  needs_location: false,
  latitude: null,
  longitude: null,
  google_place_id: null,
  ...over,
});

describe("Things to Learn", () => {
  it("groups by type, names the leftover group Other, and drops the repeated Learn tag", async () => {
    rows = [
      card({ summary: "Brown butter banana bread", subcategory: "recipe", topic: "banana bread" }),
      card({ summary: "How to say nun-si-gang", subcategory: "other", topic: "Korean pronunciation" }),
    ];
    render(<LearnScreen />);
    await screen.findByText("Brown butter banana bread");
    expect(screen.getByRole("heading", { name: "Recipes (1)" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Other (1)" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /More/ })).toBeNull();
    expect(screen.queryByText("Learn")).toBeNull();
    expect(screen.getByText("banana bread")).toBeTruthy(); // the topic still shows
  });

  it("keeps the status inside each card and saves a change", async () => {
    rows = [card({ summary: "Brown butter banana bread" })];
    render(<LearnScreen />);
    const item = (await screen.findByText("Brown butter banana bread")).closest("li")!;
    const status = within(item).getByLabelText("Status") as HTMLSelectElement;
    expect(status.value).toBe("saved");
    const pill = () => item.querySelector("span[aria-hidden]")!.textContent;
    expect(pill()).toContain("Want to");
    // The picker is not inside the card's link, so changing it does not open the save.
    expect(status.closest("a")).toBeNull();

    await userEvent.selectOptions(status, "done");
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ plan_status: "done" }));
    expect(pill()).toContain("✓");
    expect(pill()).toContain("Done");
  });
});
