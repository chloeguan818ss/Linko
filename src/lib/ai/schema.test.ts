import { describe, expect, it } from "vitest";
import { ClassificationSchema, MAX_PLACES, withPlaceName } from "./schema";

const base = {
  category: "place",
  subcategory: "activity",
  topic: "holiday events",
  location_hint: "San Diego",
  summary: "Holiday events around San Diego this weekend",
  search_keywords: ["holiday", "events", "san diego", "market", "lights"],
  needs_others: true,
  confidence: 0.9,
};

describe("places in the AI's answer", () => {
  it("keeps every place with its activity and time, and the first place is place_name", () => {
    const c = withPlaceName(
      ClassificationSchema.parse({
        ...base,
        places: [
          { name: " Balboa Park ", activity: "December Nights", when: "Dec 5-6, 5-11 pm", location_hint: null },
          { name: "Hotel del Coronado", activity: "Skating by the Sea", when: " ", location_hint: "Coronado" },
        ],
      }),
    );
    expect(c.places).toEqual([
      { name: "Balboa Park", activity: "December Nights", when: "Dec 5-6, 5-11 pm", location_hint: null },
      { name: "Hotel del Coronado", activity: "Skating by the Sea", when: null, location_hint: "Coronado" },
    ]);
    expect(c.place_name).toBe("Balboa Park");
  });

  it("drops blank names and duplicates, and keeps at most 10", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ name: `Cafe ${i}`, activity: null, when: null, location_hint: null }));
    const c = withPlaceName(
      ClassificationSchema.parse({ ...base, places: [{ name: "  ", activity: null, when: null, location_hint: null }, ...many, { name: "cafe 0", activity: null, when: null, location_hint: null }] }),
    );
    expect(c.places).toHaveLength(MAX_PLACES);
    expect(c.places[0].name).toBe("Cafe 0");
  });

  it("no places: place_name is null", () => {
    expect(withPlaceName(ClassificationSchema.parse({ ...base, places: [] })).place_name).toBeNull();
  });
});
