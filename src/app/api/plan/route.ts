import { NextResponse } from "next/server";
import { isAllowedEmail } from "@/lib/access";
import { geocodeStart, loadCandidates } from "@/lib/plan/load";
import {
  formatTime,
  makePlan,
  mapsDirectionsUrl,
  MAX_STOPS,
  PACE_STOPS,
  parseTime,
  TRAVEL_MODES,
  type LatLng,
  type Pace,
  type TravelMode,
} from "@/lib/plan/planner";
import { createClient } from "@/lib/supabase/server";

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/**
 * POST /api/plan  {date: "YYYY-MM-DD", start: {lat, lng} | {query}, mode, from: "HH:MM", to: "HH:MM",
 *                  max_travel_min?: 5-120, budget?: 1-4 | null, pace?: "relaxed" | "balanced" | "packed"}
 * Plans one day from the signed-in member's place saves. Nothing is stored.
 * The three optional choices are the design's preferences (max_travel_minutes, budget_level,
 * preferred_pace); left out, they mean the mode's own limit, any price and up to 5 stops.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return bad("Not signed in", 401);
  if (!isAllowedEmail(auth.user.email)) return bad("Linko is invite-only.", 403);

  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return bad("Send JSON");
  }

  const date = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
  if (!date) return bad("Pick a day");
  const dayOfWeek = new Date(`${date}T12:00:00Z`).getUTCDay();
  const mode = TRAVEL_MODES.includes(body.mode as TravelMode) ? (body.mode as TravelMode) : null;
  if (!mode) return bad("Pick how you're getting around");
  const fromMin = parseTime(body.from);
  const toMin = parseTime(body.to);
  if (fromMin === null || toMin === null || toMin - fromMin < 60) return bad("Pick a time window of at least an hour");

  let maxLegMin: number | undefined;
  if (body.max_travel_min !== undefined && body.max_travel_min !== null) {
    const v = body.max_travel_min;
    if (typeof v !== "number" || !Number.isInteger(v) || v < 5 || v > 120) return bad("Pick how far you'll go for one stop");
    maxLegMin = v;
  }
  let maxPriceLevel: number | null = null;
  if (body.budget !== undefined && body.budget !== null) {
    const v = body.budget;
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 4) return bad("Pick a budget");
    maxPriceLevel = v;
  }
  let maxStops = MAX_STOPS;
  if (body.pace !== undefined && body.pace !== null) {
    if (typeof body.pace !== "string" || !(body.pace in PACE_STOPS)) return bad("Pick a pace");
    maxStops = PACE_STOPS[body.pace as Pace];
  }

  const s = (body.start ?? {}) as Record<string, unknown>;
  let start: LatLng | null = null;
  if (typeof s.lat === "number" && typeof s.lng === "number" && Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180) {
    start = { lat: s.lat, lng: s.lng };
  } else if (typeof s.query === "string" && s.query.trim()) {
    start = await geocodeStart(s.query.trim().slice(0, 200));
    if (!start) return bad("Couldn't find that starting point. Try a neighborhood or an address.");
  }
  if (!start) return bad("Pick a starting point");

  const { candidates, withoutLocation } = await loadCandidates(supabase, start);
  const plan = makePlan({ dayOfWeek, start, mode, fromMin, toMin, candidates, maxStops, maxLegMin, maxPriceLevel });

  return NextResponse.json({
    ok: true,
    considered: candidates.length,
    without_location: withoutLocation,
    stops: plan.stops.map((p) => ({
      id: p.candidate.id,
      name: p.candidate.name,
      address: p.candidate.address,
      subcategory: p.candidate.subcategory,
      summary: p.candidate.summary,
      price_level: p.candidate.priceLevel,
      slot: p.slot,
      arrive: formatTime(p.arriveMin),
      leave: formatTime(p.leaveMin),
      travel_min: p.travelMin,
      hours_known: p.hoursKnown,
    })),
    skipped: plan.skipped.map((x) => ({ id: x.candidate.id, name: x.candidate.name, reason: x.reason })),
    maps_url: mapsDirectionsUrl(start, plan.stops.map((p) => p.candidate), mode),
  });
}
