import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import type { SaveCardData } from "@/lib/saves";
import { mapData } from "./map-screen";

const item = (id: string, category = "place") => ({ id, category, plan_status: "saved" }) as SaveCardData;
const p = (id: string, saved_item_id: string, confirmed: boolean, lat: number | null = 32.7) => ({
  id, saved_item_id, name: `Place ${id}`, activity: null, when_text: null, latitude: lat, longitude: lat === null ? null : -117.1, location_confirmed: confirmed,
});

describe("mapData", () => {
  it("gives a save with several confirmed places one pin per place", () => {
    const { pinned, needsLocation } = mapData([item("list")], [p("a", "list", true), p("b", "list", true)]);
    expect(pinned.map((x) => [x.id, x.item.id])).toEqual([["a", "list"], ["b", "list"]]);
    expect(needsLocation).toEqual([]);
  });

  it("lists saves with a place still to confirm, and place saves with no place at all", () => {
    const { pinned, needsLocation } = mapData(
      [item("half"), item("empty"), item("recipe", "learn")],
      [p("a", "half", true), p("b", "half", false), p("c", "half", true, null)],
    );
    expect(pinned.map((x) => x.id)).toEqual(["a"]);
    expect(needsLocation.map((i) => i.id)).toEqual(["half", "empty"]);
  });
});
