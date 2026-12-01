/**
 * "Plan a day": picks a few of the member's saved places and puts them in a
 * realistic order for one day. Pure rules, no AI, so the result is predictable
 * and easy to explain:
 *
 * - Meals: food places only go in a meal window (lunch 11:30-14:00, dinner
 *   17:30-20:30), at most one each. While a meal is due and a food place is
 *   reachable, nothing else is scheduled into that window.
 * - Cafes: at most one, outside meal windows.
 * - Everything else (activity, outdoors, shopping, event, other): outside meal windows.
 * - Distance: travel time is estimated from straight-line distance for the
 *   chosen way of getting around (faster past the first few km by car or transit);
 *   one leg may not be longer than the member's "longest trip per stop"
 *   (the design's max_travel_minutes), or by default that mode's limit
 *   (45 min by car, 60 transit, 30 bike, 25 walking).
 *   Each next stop is the closest place that fits the time slot.
 * - Budget: places above the member's highest Google price level are left out;
 *   places without a price level (most parks, museums, shops) are kept.
 * - Pace: relaxed / balanced / packed = at most 2 / 3 / 5 stops.
 * - Opening hours (Google, live): a place must be open from arrival to leaving.
 *   Places without hours data are allowed and marked "hours unknown".
 * - Not everything fits: at most MAX_STOPS stops inside the member's time window,
 *   with a stop kept free for each meal still due; every place left out gets a reason.
 */

import type { OpeningPeriod } from "@/lib/places";

export type TravelMode = "driving" | "transit" | "walking" | "bicycling";
export const TRAVEL_MODES: TravelMode[] = ["driving", "transit", "walking", "bicycling"];

export type LatLng = { lat: number; lng: number };

export type PlanCandidate = {
  id: string;
  name: string;
  summary: string | null;
  subcategory: string | null;
  lat: number;
  lng: number;
  google_place_id: string | null;
  address: string | null;
  /** null = Google has no hours for this place (or Places is not configured). */
  periods: OpeningPeriod[] | null;
  /** Google price level, 0 free ... 4 very expensive; null = unknown. Fetched live, never stored. */
  priceLevel: number | null;
};

export type PlanInput = {
  /** 0 = Sunday ... 6 = Saturday, for the planned day. */
  dayOfWeek: number;
  start: LatLng;
  mode: TravelMode;
  /** Minutes after midnight. */
  fromMin: number;
  toMin: number;
  candidates: PlanCandidate[];
  /** Most stops in the day (see PACE_STOPS). Default MAX_STOPS. */
  maxStops?: number;
  /** Longest single trip to a stop, in minutes. Default: the mode's limit (maxLegMinutes). */
  maxLegMin?: number;
  /** Highest Google price level to include (1 $ ... 4 $$$$). null/undefined = any. */
  maxPriceLevel?: number | null;
};

export type PlanStop = {
  candidate: PlanCandidate;
  arriveMin: number;
  leaveMin: number;
  travelMin: number;
  slot: "lunch" | "dinner" | "cafe" | "activity";
  hoursKnown: boolean;
};

export type SkippedPlace = { candidate: PlanCandidate; reason: string };

export type Plan = { stops: PlanStop[]; skipped: SkippedPlace[] };

export const MAX_STOPS = 5;

/** The design's preferred_pace: roughly 1-2, 3, or 4+ stops a day. */
export type Pace = "relaxed" | "balanced" | "packed";
export const PACE_STOPS: Record<Pace, number> = { relaxed: 2, balanced: 3, packed: MAX_STOPS };

const LUNCH = { start: 11 * 60 + 30, end: 14 * 60 };
const DINNER = { start: 17 * 60 + 30, end: 20 * 60 + 30 };
/** How long before a meal window a food place may be reached and waited for. */
const MAX_WAIT_MIN = 45;

/** Minutes spent at a stop, by subcategory. */
const VISIT_MIN: Record<string, number> = {
  food: 75,
  cafe: 45,
  shopping: 45,
  activity: 90,
  outdoors: 90,
  event: 120,
  other: 60,
};
export const visitMinutes = (subcategory: string | null) => VISIT_MIN[subcategory ?? "other"] ?? 60;

/**
 * Speeds (km/h), fixed overhead (min) and the longest single leg (min) per mode.
 * Driving and transit are faster past the first few km (freeways, express lines):
 * the first `slowKm` of road go at `kmh`, the rest at `fastKmh`.
 * Tuned 2026-11-30 after team testing: a single 30 km/h average made a ~20-minute
 * San Diego freeway drive look like 47 minutes and dropped it as "too far".
 */
const MODE: Record<TravelMode, { kmh: number; fastKmh: number; slowKm: number; overhead: number; maxLeg: number }> = {
  walking: { kmh: 4.5, fastKmh: 4.5, slowKm: 0, overhead: 0, maxLeg: 25 },
  bicycling: { kmh: 14, fastKmh: 14, slowKm: 0, overhead: 2, maxLeg: 30 },
  transit: { kmh: 16, fastKmh: 28, slowKm: 3, overhead: 8, maxLeg: 60 },
  driving: { kmh: 25, fastKmh: 60, slowKm: 4, overhead: 5, maxLeg: 45 },
};
export const maxLegMinutes = (mode: TravelMode) => MODE[mode].maxLeg;

export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Estimated travel minutes: straight line x 1.3 for real streets, slower first km, plus the mode's overhead. */
export function travelMinutes(a: LatLng, b: LatLng, mode: TravelMode): number {
  const km = distanceKm(a, b) * 1.3;
  if (km < 0.05) return 0;
  const m = MODE[mode];
  const slow = Math.min(km, m.slowKm || km);
  const fast = km - slow;
  return Math.max(1, Math.round((slow / m.kmh + fast / m.fastKmh) * 60 + m.overhead));
}

const WEEK = 7 * 24 * 60;

/**
 * True if the place is open for the whole visit [from, to) on that day (minutes after midnight).
 * Periods are weekly; a period that closes the next day or has no close (24 hours) is handled.
 */
export function isOpenThrough(periods: OpeningPeriod[], dayOfWeek: number, fromMin: number, toMin: number): boolean {
  const from = dayOfWeek * 24 * 60 + fromMin;
  const to = dayOfWeek * 24 * 60 + toMin;
  for (const p of periods) {
    if (!p.close) return true; // open around the clock
    const open = p.open.day * 24 * 60 + p.open.minute;
    let close = p.close.day * 24 * 60 + p.close.minute;
    if (close <= open) close += WEEK; // wraps past Saturday night
    for (const shift of [0, WEEK, -WEEK]) {
      if (open + shift <= from && to <= close + shift) return true;
    }
  }
  return false;
}

/** True if the place is open at any time on that day. */
export function opensThatDay(periods: OpeningPeriod[], dayOfWeek: number): boolean {
  const dayStart = dayOfWeek * 24 * 60;
  const dayEnd = dayStart + 24 * 60;
  for (const p of periods) {
    if (!p.close) return true;
    const open = p.open.day * 24 * 60 + p.open.minute;
    let close = p.close.day * 24 * 60 + p.close.minute;
    if (close <= open) close += WEEK;
    for (const shift of [0, WEEK, -WEEK]) {
      if (open + shift < dayEnd && close + shift > dayStart) return true;
    }
  }
  return false;
}

type Option = { c: PlanCandidate; arrive: number; travel: number; slot: PlanStop["slot"]; score: number };

export function makePlan(input: PlanInput): Plan {
  const maxStops = input.maxStops ?? MAX_STOPS;
  const { mode, dayOfWeek } = input;
  const maxLeg = input.maxLegMin ?? maxLegMinutes(mode);
  const budget = input.maxPriceLevel ?? null;
  const overBudget = (c: PlanCandidate) => budget !== null && c.priceLevel !== null && c.priceLevel > budget;
  const remaining = new Map(input.candidates.filter((c) => !overBudget(c)).map((c) => [c.id, c]));
  const stops: PlanStop[] = [];
  let t = input.fromMin;
  let pos: LatLng = input.start;
  let hadLunch = false;
  let hadDinner = false;
  let hadCafe = false;

  const isFood = (c: PlanCandidate) => c.subcategory === "food";
  const meals = () => [
    { name: "lunch" as const, ...LUNCH, pending: !hadLunch },
    { name: "dinner" as const, ...DINNER, pending: !hadDinner },
  ];

  const openOk = (c: PlanCandidate, arrive: number, leave: number) =>
    c.periods === null || isOpenThrough(c.periods, dayOfWeek, arrive, leave);

  /** A food place that could still serve a pending meal from where we are now. */
  const foodStillPossibleFor = (meal: { start: number; end: number }) =>
    [...remaining.values()].some((c) => {
      if (!isFood(c)) return false;
      const travel = travelMinutes(pos, c, mode);
      if (travel > maxLeg) return false;
      const arrive = Math.max(t + travel, meal.start);
      const leave = arrive + visitMinutes(c.subcategory);
      return arrive < meal.end && leave <= input.toMin && openOk(c, arrive, leave);
    });

  while (stops.length < maxStops) {
    const options: Option[] = [];
    // Keep one stop free for every meal still due that a saved food place could serve.
    const mealsAhead = meals().filter((m) => m.pending && m.end > t && m.start < input.toMin && foodStillPossibleFor(m)).length;
    const freeForOthers = maxStops - stops.length - mealsAhead;
    for (const c of remaining.values()) {
      const travel = travelMinutes(pos, c, mode);
      if (travel > maxLeg) continue;
      let arrive = t + travel;
      let slot: PlanStop["slot"];

      if (isFood(c)) {
        const meal = meals().find((m) => m.pending && arrive < m.end && arrive >= m.start - MAX_WAIT_MIN);
        if (!meal) continue;
        arrive = Math.max(arrive, meal.start);
        slot = meal.name;
      } else {
        if (freeForOthers <= 0) continue;
        if (c.subcategory === "cafe") {
          if (hadCafe) continue;
          slot = "cafe";
        } else {
          slot = "activity";
        }
        const leaveBy = arrive + visitMinutes(c.subcategory);
        // Don't let a non-food stop eat into a meal that is still due and can still happen.
        const blocks = meals().some(
          (m) => m.pending && arrive < m.end && leaveBy > m.start + 30 && foodStillPossibleFor(m),
        );
        if (blocks) continue;
      }

      const leave = arrive + visitMinutes(c.subcategory);
      if (leave > input.toMin) continue;
      if (!openOk(c, arrive, leave)) continue;
      const wait = arrive - (t + travel);
      options.push({ c, arrive, travel, slot, score: travel + wait * 0.5 });
    }

    if (options.length === 0) {
      // Nothing fits right now. If a meal is still due later and a food place could serve it, jump ahead to it.
      const next = meals().find((m) => m.pending && m.start - MAX_WAIT_MIN > t && foodStillPossibleFor(m));
      if (next) {
        t = next.start - MAX_WAIT_MIN;
        continue;
      }
      break;
    }

    options.sort((a, b) => a.score - b.score || a.c.name.localeCompare(b.c.name));
    const best = options[0];
    const leave = best.arrive + visitMinutes(best.c.subcategory);
    stops.push({
      candidate: best.c,
      arriveMin: best.arrive,
      leaveMin: leave,
      travelMin: best.travel,
      slot: best.slot,
      hoursKnown: best.c.periods !== null,
    });
    if (best.slot === "lunch") hadLunch = true;
    if (best.slot === "dinner") hadDinner = true;
    if (best.slot === "cafe") hadCafe = true;
    remaining.delete(best.c.id);
    t = leave;
    pos = best.c;
  }

  const skipped: SkippedPlace[] = [
    ...input.candidates.filter(overBudget).map((c) => ({ candidate: c, reason: `Over your budget (${"$".repeat(c.priceLevel!)})` })),
    ...[...remaining.values()].map((c) => ({ candidate: c, reason: skipReason(c) })),
  ];
  return { stops, skipped };

  function skipReason(c: PlanCandidate): string {
    if (c.periods !== null && !opensThatDay(c.periods, dayOfWeek)) return "Closed that day";
    const fromStart = travelMinutes(input.start, c, mode);
    const nearest = Math.min(fromStart, ...stops.map((s) => travelMinutes(s.candidate, c, mode)));
    if (nearest > maxLeg) return `Too far (${nearest} min ${modeWord(mode)}, your limit is ${maxLeg})`;
    if (isFood(c) && hadLunch && hadDinner) return "Both meals already planned";
    if (isFood(c)) return "Didn't fit a meal time";
    if (c.subcategory === "cafe" && hadCafe) return "Already one cafe in the plan";
    if (stops.length >= maxStops) return `Plan is full (${maxStops} stops)${maxStops < MAX_STOPS ? ". Pick a busier pace for more" : ""}`;
    return "Didn't fit the time or opening hours";
  }
}

const modeWord = (mode: TravelMode) =>
  ({ driving: "by car", transit: "by transit", walking: "on foot", bicycling: "by bike" })[mode];

/** "HH:MM" -> minutes after midnight, or null. */
export function parseTime(s: unknown): number | null {
  if (typeof s !== "string") return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Minutes after midnight -> "1:30 PM". */
export function formatTime(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  const suffix = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Google Maps directions link (documented "Maps URLs" format): start -> stops in order. */
export function mapsDirectionsUrl(start: LatLng, stops: PlanCandidate[], mode: TravelMode): string | null {
  if (stops.length === 0) return null;
  const ll = (p: LatLng) => `${p.lat},${p.lng}`;
  const last = stops[stops.length - 1];
  const middle = stops.slice(0, -1);
  const q = new URLSearchParams({ api: "1", origin: ll(start), destination: ll(last), travelmode: mode });
  if (last.google_place_id) q.set("destination_place_id", last.google_place_id);
  if (middle.length) {
    q.set("waypoints", middle.map(ll).join("|"));
    if (middle.every((s) => s.google_place_id)) q.set("waypoint_place_ids", middle.map((s) => s.google_place_id).join("|"));
  }
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}
