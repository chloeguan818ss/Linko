import { describe, expect, it } from "vitest";
import type { OpeningPeriod } from "@/lib/places";
import {
  formatTime,
  isOpenThrough,
  makePlan,
  mapsDirectionsUrl,
  opensThatDay,
  PACE_STOPS,
  parseTime,
  travelMinutes,
  type PlanCandidate,
} from "./planner";

// Convoy St area, San Diego. ~0.01 deg lat ~ 1.1 km.
const START = { lat: 32.8245, lng: -117.155 };
const near = (dLat: number, dLng = 0) => ({ lat: START.lat + dLat, lng: START.lng + dLng });
const SAT = 6;

/** Open every day from `from` to `to` (hours). */
const daily = (from: number, to: number): OpeningPeriod[] =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => ({ open: { day: d, minute: from * 60 }, close: { day: d, minute: to * 60 } }));

let n = 0;
const place = (
  name: string,
  subcategory: string,
  at: { lat: number; lng: number },
  periods: OpeningPeriod[] | null = daily(8, 22),
  priceLevel: number | null = null,
): PlanCandidate => ({
  id: `id-${++n}`,
  name,
  summary: null,
  subcategory,
  lat: at.lat,
  lng: at.lng,
  google_place_id: `place-${n}`,
  address: null,
  periods,
  priceLevel,
});

const plan = (candidates: PlanCandidate[], over: Partial<Parameters<typeof makePlan>[0]> = {}) =>
  makePlan({ dayOfWeek: SAT, start: START, mode: "driving", fromMin: 10 * 60, toMin: 21 * 60, candidates, ...over });

const names = (p: ReturnType<typeof makePlan>) => p.stops.map((s) => s.candidate.name);

describe("makePlan", () => {
  it("builds a day around lunch and dinner and does not use every save", () => {
    const saves = [
      place("Ramen shop", "food", near(0.01)),
      place("Dumpling house", "food", near(0.012)),
      place("Taco stand", "food", near(0.02)),
      place("Matcha cafe", "cafe", near(0.005)),
      place("Boba shop", "cafe", near(0.006)),
      place("Museum", "activity", near(0.015)),
      place("Beach", "outdoors", near(0.03)),
      place("Thrift store", "shopping", near(0.008)),
      place("Escape room", "activity", near(0.018)),
      place("Bookstore", "shopping", near(0.009)),
    ];
    const p = plan(saves);
    expect(p.stops.length).toBeGreaterThanOrEqual(3);
    expect(p.stops.length).toBeLessThanOrEqual(5);
    expect(p.stops.length + p.skipped.length).toBe(10);

    // Lunch and dinner both happen, at food places, inside their windows; one cafe at most.
    const food = p.stops.filter((s) => s.candidate.subcategory === "food");
    expect(food.map((s) => s.slot)).toEqual(["lunch", "dinner"]);
    expect(food[0].arriveMin).toBeGreaterThanOrEqual(690);
    expect(food[0].arriveMin).toBeLessThan(840);
    expect(food[1].arriveMin).toBeGreaterThanOrEqual(1050);
    expect(food[1].arriveMin).toBeLessThan(1230);
    expect(p.stops.filter((s) => s.candidate.subcategory === "cafe").length).toBeLessThanOrEqual(1);
    expect(p.skipped.find((s) => s.candidate.name === "Taco stand")?.reason).toBe("Both meals already planned");
    // Times only move forward and stay inside the member's window.
    let t = 600;
    for (const s of p.stops) {
      expect(s.arriveMin).toBeGreaterThanOrEqual(t + s.travelMin);
      expect(s.leaveMin).toBeLessThanOrEqual(21 * 60);
      t = s.leaveMin;
    }
    for (const s of p.skipped) expect(s.reason).toBeTruthy();
  });

  it("puts lunch at a food place in the lunch window, not at 10 am", () => {
    const p = plan([place("Museum", "activity", near(0.01)), place("Ramen shop", "food", near(0.011))]);
    expect(names(p)).toEqual(["Museum", "Ramen shop"]);
    expect(p.stops[1].slot).toBe("lunch");
    expect(p.stops[1].arriveMin).toBeGreaterThanOrEqual(690);
  });

  it("skips a place that is closed that day, and says so", () => {
    const closedSat: OpeningPeriod[] = [1, 2, 3, 4, 5].map((d) => ({ open: { day: d, minute: 600 }, close: { day: d, minute: 1200 } }));
    const p = plan([place("Weekday cafe", "cafe", near(0.002), closedSat), place("Park", "outdoors", near(0.004))]);
    expect(names(p)).toEqual(["Park"]);
    expect(p.skipped[0]).toMatchObject({ reason: "Closed that day" });
  });

  it("respects opening hours within the day", () => {
    const evenings = daily(17, 23);
    const p = plan([place("Night market", "event", near(0.003), evenings)], { fromMin: 10 * 60, toMin: 14 * 60 });
    expect(p.stops).toHaveLength(0);
    expect(p.skipped[0].reason).toBe("Didn't fit the time or opening hours");
  });

  it("keeps places without hours data, marked as unknown", () => {
    const p = plan([place("Mystery spot", "activity", near(0.002), null)]);
    expect(p.stops[0]).toMatchObject({ hoursKnown: false });
  });

  it("leaves out places too far for the chosen way of getting around", () => {
    const farAway = { lat: START.lat + 0.3, lng: START.lng }; // ~33 km
    const walk = plan([place("Far beach", "outdoors", farAway), place("Nearby park", "outdoors", near(0.003))], { mode: "walking" });
    expect(names(walk)).toEqual(["Nearby park"]);
    expect(walk.skipped[0].reason).toMatch(/^Too far \(\d+ min on foot, your limit is 25\)$/);
  });

  it("goes to the closest fitting place next", () => {
    const p = plan([place("Far museum", "activity", near(0.05)), place("Close museum", "activity", near(0.004))], { toMin: 11 * 60 + 40 });
    expect(names(p)[0]).toBe("Close museum");
  });

  it("allows at most one cafe", () => {
    const p = plan([place("Cafe A", "cafe", near(0.002)), place("Cafe B", "cafe", near(0.003))], { fromMin: 14 * 60, toMin: 17 * 60 });
    expect(p.stops).toHaveLength(1);
    expect(p.skipped[0].reason).toBe("Already one cafe in the plan");
  });

  it("stops at the stop limit", () => {
    const many = Array.from({ length: 8 }, (_, i) => place(`Shop ${i}`, "shopping", near(0.001 * (i + 1))));
    const p = plan(many, { fromMin: 8 * 60, toMin: 23 * 60, maxStops: 3 });
    expect(p.stops).toHaveLength(3);
    expect(p.skipped.every((s) => s.reason === "Plan is full (3 stops). Pick a busier pace for more")).toBe(true);
  });

  it("uses the member's longest trip per stop instead of the mode's limit", () => {
    const across = { lat: START.lat - 0.145, lng: START.lng }; // ~32 min by car
    expect(names(plan([place("Downtown museum", "activity", across)]))).toEqual(["Downtown museum"]); // car default 45
    const strict = plan([place("Downtown museum", "activity", across), place("Close park", "outdoors", near(0.004))], { maxLegMin: 15 });
    expect(names(strict)).toEqual(["Close park"]);
    expect(strict.skipped[0].reason).toMatch(/^Too far \(\d+ min by car, your limit is 15\)$/);
    const farAway = { lat: START.lat + 0.03, lng: START.lng }; // ~4.3 km, about an hour on foot
    expect(names(plan([place("Far park", "outdoors", farAway)], { mode: "walking" }))).toEqual([]);
    expect(names(plan([place("Far park", "outdoors", farAway)], { mode: "walking", maxLegMin: 60 }))).toEqual(["Far park"]);
  });

  it("leaves out places above the budget and keeps places with no price level", () => {
    const saves = [
      place("Omakase", "food", near(0.003), daily(8, 22), 4),
      place("Ramen shop", "food", near(0.006), daily(8, 22), 1),
      place("Steakhouse", "food", near(0.004), daily(8, 22), 3),
      place("Free park", "outdoors", near(0.002), daily(6, 22), 0),
      place("Museum", "activity", near(0.005), daily(8, 22), null),
    ];
    const p = plan(saves, { maxPriceLevel: 2 });
    expect(names(p)).toContain("Ramen shop");
    expect(names(p)).not.toContain("Omakase");
    expect(names(p)).not.toContain("Steakhouse");
    expect(p.skipped.find((s) => s.candidate.name === "Omakase")?.reason).toBe("Over your budget ($$$$)");
    expect(p.skipped.find((s) => s.candidate.name === "Steakhouse")?.reason).toBe("Over your budget ($$$)");
    expect(p.stops.length + p.skipped.length).toBe(5);
    // Any budget: the closest food place wins lunch.
    expect(plan(saves).stops.find((s) => s.slot === "lunch")?.candidate.name).toBe("Omakase");
  });

  it("follows the pace: relaxed 2, balanced 3, packed 5 stops", () => {
    expect(PACE_STOPS).toEqual({ relaxed: 2, balanced: 3, packed: 5 });
    const many = Array.from({ length: 8 }, (_, i) => place(`Shop ${i}`, "shopping", near(0.001 * (i + 1))));
    const relaxed = plan(many, { fromMin: 8 * 60, toMin: 23 * 60, maxStops: PACE_STOPS.relaxed });
    expect(relaxed.stops).toHaveLength(2);
    expect(relaxed.skipped[0].reason).toBe("Plan is full (2 stops). Pick a busier pace for more");
    const packed = plan(many, { fromMin: 8 * 60, toMin: 23 * 60, maxStops: PACE_STOPS.packed });
    expect(packed.stops).toHaveLength(5);
    expect(packed.skipped[0].reason).toBe("Plan is full (5 stops)");
  });

  it("returns an empty plan with no candidates", () => {
    expect(plan([])).toEqual({ stops: [], skipped: [] });
  });
});

describe("helpers", () => {
  it("treats a ~16 km San Diego drive as about half an hour, not too far (team test 2026-11-30)", () => {
    const across = { lat: START.lat - 0.145, lng: START.lng }; // ~16 km straight, Convoy St to downtown
    const minutes = travelMinutes(START, across, "driving");
    expect(minutes).toBeGreaterThanOrEqual(25);
    expect(minutes).toBeLessThanOrEqual(35);
    const p = plan([place("Downtown museum", "activity", across)]);
    expect(names(p)).toEqual(["Downtown museum"]);
  });

  it("estimates travel time by mode", () => {
    const a = START;
    const b = near(0.045); // ~5 km
    expect(travelMinutes(a, b, "walking")).toBeGreaterThan(travelMinutes(a, b, "bicycling"));
    expect(travelMinutes(a, b, "bicycling")).toBeGreaterThan(travelMinutes(a, b, "driving"));
    expect(travelMinutes(a, a, "driving")).toBe(0);
  });

  it("checks opening hours, including past midnight and 24 hours", () => {
    const lateNight: OpeningPeriod[] = [{ open: { day: SAT, minute: 18 * 60 }, close: { day: 0, minute: 2 * 60 } }];
    expect(isOpenThrough(lateNight, SAT, 22 * 60, 23 * 60)).toBe(true);
    expect(isOpenThrough(lateNight, SAT, 12 * 60, 13 * 60)).toBe(false);
    expect(isOpenThrough([{ open: { day: 0, minute: 0 }, close: null }], 3, 600, 700)).toBe(true);
    expect(opensThatDay(lateNight, SAT)).toBe(true);
    expect(opensThatDay(lateNight, 0)).toBe(true); // Sunday 0:00-2:00
    expect(opensThatDay(lateNight, 3)).toBe(false);
  });

  it("parses and formats times", () => {
    expect(parseTime("09:30")).toBe(570);
    expect(parseTime("24:00")).toBeNull();
    expect(parseTime("noon")).toBeNull();
    expect(formatTime(570)).toBe("9:30 AM");
    expect(formatTime(12 * 60)).toBe("12:00 PM");
    expect(formatTime(18 * 60 + 5)).toBe("6:05 PM");
  });

  it("builds a Google Maps directions link through the stops in order", () => {
    const a = place("A", "cafe", near(0.001));
    const b = place("B", "food", near(0.002));
    const url = new URL(mapsDirectionsUrl(START, [a, b], "walking")!);
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("travelmode")).toBe("walking");
    expect(url.searchParams.get("destination")).toBe(`${b.lat},${b.lng}`);
    expect(url.searchParams.get("destination_place_id")).toBe(b.google_place_id);
    expect(url.searchParams.get("waypoints")).toBe(`${a.lat},${a.lng}`);
    expect(url.searchParams.get("waypoint_place_ids")).toBe(a.google_place_id);
    expect(mapsDirectionsUrl(START, [], "driving")).toBeNull();
  });
});
