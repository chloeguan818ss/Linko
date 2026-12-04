"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { DateSheet } from "./date-sheet";
import { dayOptions, shortLabel } from "./days";

type Mode = "driving" | "transit" | "walking" | "bicycling";
const MODES: { value: Mode; label: string; word: string }[] = [
  { value: "driving", label: "Car", word: "by car" },
  { value: "transit", label: "Transit", word: "by transit" },
  { value: "walking", label: "Walk", word: "walk" },
  { value: "bicycling", label: "Bike", word: "by bike" },
];
const SLOT_LABEL: Record<string, string> = { lunch: "Lunch", dinner: "Dinner", cafe: "Coffee break", activity: "" };

/** Longest trip per stop (the design's max_travel_minutes). Until the member picks one, it follows the way of getting around. */
const TRAVEL_LIMITS = [15, 30, 45, 60];
const DEFAULT_LIMIT: Record<Mode, number> = { driving: 45, transit: 60, walking: 30, bicycling: 30 };
/** Highest Google price level to include (the design's budget_level). null = any. */
const BUDGETS: { value: number | null; label: string }[] = [
  { value: null, label: "Any" },
  { value: 1, label: "$" },
  { value: 2, label: "$$" },
  { value: 3, label: "$$$" },
];
type Pace = "relaxed" | "balanced" | "packed";
/** The design's preferred_pace. Stop counts match PACE_STOPS in src/lib/plan/planner.ts. */
const PACES: { value: Pace; label: string; stops: number }[] = [
  { value: "relaxed", label: "Relaxed", stops: 2 },
  { value: "balanced", label: "Balanced", stops: 3 },
  { value: "packed", label: "Packed", stops: 5 },
];

/** Choices are remembered on this phone only (nothing is stored on the server). */
const PREFS_KEY = "linko.plan.prefs";
type Prefs = { mode: Mode; maxTravel: number | null; budget: number | null; pace: Pace };
function readPrefsRaw(): string | null {
  try {
    return window.localStorage.getItem(PREFS_KEY);
  } catch {
    return null;
  }
}
const noSubscription = () => () => {};
function parsePrefs(raw: string | null): Partial<Prefs> {
  try {
    const p = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const out: Partial<Prefs> = {};
    if (MODES.some((m) => m.value === p.mode)) out.mode = p.mode as Mode;
    if (p.maxTravel === null || TRAVEL_LIMITS.includes(p.maxTravel as number)) out.maxTravel = p.maxTravel as number | null;
    if (BUDGETS.some((b) => b.value === p.budget)) out.budget = p.budget as number | null;
    if (PACES.some((x) => x.value === p.pace)) out.pace = p.pace as Pace;
    return out;
  } catch {
    return {};
  }
}
function writePrefs(p: Prefs) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // Private mode or storage blocked: choices just aren't remembered.
  }
}

export type PlanRequest = {
  date: string;
  start: { lat: number; lng: number } | { query: string };
  mode: Mode;
  from: string;
  to: string;
  max_travel_min: number;
  budget: number | null;
  pace: Pace;
};
export type PlanResponse = {
  ok: boolean;
  error?: string;
  considered?: number;
  without_location?: number;
  stops?: { id: string; name: string; address: string | null; subcategory: string | null; summary: string | null; price_level?: number | null; slot: string; arrive: string; leave: string; travel_min: number; hours_known: boolean }[];
  skipped?: { id: string; name: string; reason: string }[];
  maps_url?: string | null;
};

async function postPlan(req: PlanRequest): Promise<PlanResponse> {
  const res = await fetch("/api/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req) });
  try {
    return (await res.json()) as PlanResponse;
  } catch {
    return { ok: false, error: "Could not make a plan. Please try again." };
  }
}

export type Position = { lat: number; lng: number; accuracy?: number };
/** Location problems the screen explains: "blocked" (permission off), "unavailable" (no fix, timeout). */
export type LocationProblem = "blocked" | "unavailable";
export type PermissionAnswer = "granted" | "denied" | "prompt" | "unknown";

/** GeolocationPositionError code 1 = PERMISSION_DENIED; 2 (unavailable) and 3 (timeout) are not settings problems. */
export function locationProblem(e: unknown): LocationProblem {
  return (e as { code?: unknown } | null)?.code === 1 ? "blocked" : "unavailable";
}

function getPosition(): Promise<Position> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject({ code: 2 });
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      reject,
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  });
}

/** Whether the browser already knows location is blocked for this site (iPhone Safari 16+). */
async function getLocationPermission(): Promise<PermissionAnswer> {
  try {
    if (!navigator.permissions?.query) return "unknown";
    return (await navigator.permissions.query({ name: "geolocation" as PermissionName })).state;
  } catch {
    return "unknown";
  }
}

export function PlanScreen({
  requestPlan = postPlan,
  locate = getPosition,
  locationPermission = getLocationPermission,
  now,
}: {
  requestPlan?: (req: PlanRequest) => Promise<PlanResponse>;
  locate?: () => Promise<Position>;
  locationPermission?: () => Promise<PermissionAnswer>;
  now?: Date;
}) {
  const days = useMemo(() => dayOptions(now), [now]);
  const [date, setDate] = useState(days[0].date);
  const [startText, setStartText] = useState("");
  const [from, setFrom] = useState("10:00");
  const [to, setTo] = useState("21:00");
  // Choices saved on this phone (read after hydration), overridden by what the member taps now.
  const savedRaw = useSyncExternalStore(noSubscription, readPrefsRaw, () => null);
  const saved = useMemo(() => parsePrefs(savedRaw), [savedRaw]);
  const [picked, setPicked] = useState<Partial<Prefs>>({});
  const pick = <K extends keyof Prefs>(key: K, value: Prefs[K]) => setPicked((p) => ({ ...p, [key]: value }));
  const choice = <K extends keyof Prefs>(key: K, fallback: Prefs[K]): Prefs[K] =>
    key in picked ? (picked[key] as Prefs[K]) : key in saved ? (saved[key] as Prefs[K]) : fallback;
  const mode = choice("mode", "driving");
  const maxTravel = choice("maxTravel", null);
  const budget = choice("budget", null);
  const pace = choice("pace", "balanced");
  const [busy, setBusy] = useState<null | "locating" | "planning">(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [here, setHere] = useState<Position | null>(null);
  const [locNote, setLocNote] = useState<LocationProblem | null>(null);

  // Already blocked: show how to turn location on before anyone taps.
  useEffect(() => {
    let live = true;
    void locationPermission().then((state) => {
      if (live && state === "denied") setLocNote("blocked");
    });
    return () => {
      live = false;
    };
    // Checked once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const travelLimit = maxTravel ?? DEFAULT_LIMIT[mode];

  async function run(start: PlanRequest["start"]) {
    writePrefs({ mode, maxTravel, budget, pace });
    setBusy("planning");
    setError(null);
    setPlan(null);
    setCopied(false);
    try {
      const r = await requestPlan({ date, start, mode, from, to, max_travel_min: travelLimit, budget, pace });
      if (r.ok) setPlan(r);
      else setError(r.error ?? "Could not make a plan.");
    } catch {
      setError("Could not make a plan. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function useMyLocation() {
    setBusy("locating");
    setError(null);
    setLocNote(null);
    let pos: Position;
    try {
      pos = await locate();
    } catch (e) {
      setBusy(null);
      setLocNote(locationProblem(e));
      return;
    }
    setHere(pos);
    await run({ lat: pos.lat, lng: pos.lng });
  }

  function typeInstead() {
    setHere(null);
    setLocNote(null);
    // The text box is back on the next render.
    setTimeout(() => document.getElementById("plan-start")?.focus(), 0);
  }

  function submitTyped(e: React.FormEvent) {
    e.preventDefault();
    if (here) {
      void run({ lat: here.lat, lng: here.lng });
      return;
    }
    if (!startText.trim()) {
      setError("Type a starting area, or use your current location.");
      return;
    }
    void run({ query: startText.trim() });
  }

  async function copyList() {
    if (!plan?.stops) return;
    const day = days.find((d) => d.date === date)?.label ?? shortLabel(date);
    const text = [`Linko plan · ${day}`, ...plan.stops.map((s) => `${s.arrive} ${s.name}${s.address ? `, ${s.address}` : ""}`), plan.maps_url ? `Route: ${plan.maps_url}` : ""]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const modeWord = MODES.find((m) => m.value === mode)!.word;
  const isQuickDay = days.some((d) => d.date === date);
  const chip = (on: boolean) =>
    `min-h-11 rounded-xl border px-3 text-sm font-medium ${on ? "border-accent bg-accent text-white" : "border-neutral-300 bg-white text-neutral-800"}`;

  return (
    <div>
      <h1 className="mb-1 text-xl font-semibold">Plan a day</h1>
      <p className="mb-4 text-sm text-neutral-600">Linko picks a few of your saved places that fit your day: meals at meal times, close to each other, within your budget, and open when you get there.</p>

      <form onSubmit={submitTyped} aria-label="Plan options" className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-4">
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-neutral-700">Day</legend>
          <div className="flex flex-wrap gap-2">
            {days.map((d) => (
              <button key={d.date} type="button" className={chip(d.date === date)} aria-pressed={d.date === date} onClick={() => setDate(d.date)}>
                {d.label}
              </button>
            ))}
            <button
              type="button"
              className={`${chip(!isQuickDay)} inline-flex items-center gap-1.5`}
              aria-pressed={!isQuickDay}
              aria-haspopup="dialog"
              aria-label={isQuickDay ? "Other day" : `Other day: ${shortLabel(date)}`}
              onClick={() => setCalendarOpen(true)}
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 flex-none" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="5" width="18" height="16" rx="3" />
                <path d="M3 10h18M8 3v4M16 3v4" />
              </svg>
              {isQuickDay ? "Other day" : shortLabel(date)}
            </button>
          </div>
          {calendarOpen ? (
            <DateSheet
              value={date}
              now={now}
              onClose={() => setCalendarOpen(false)}
              onPick={(d) => {
                setDate(d);
                setCalendarOpen(false);
              }}
            />
          ) : null}
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-neutral-700">Getting around</legend>
          <div className="grid grid-cols-4 gap-2">
            {MODES.map((m) => (
              <button key={m.value} type="button" className={chip(m.value === mode)} aria-pressed={m.value === mode} onClick={() => pick("mode", m.value)}>
                {m.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-neutral-700">Longest trip per stop</legend>
          <div className="grid grid-cols-4 gap-2">
            {TRAVEL_LIMITS.map((m) => (
              <button key={m} type="button" className={`${chip(m === travelLimit)} whitespace-nowrap px-1`} aria-pressed={m === travelLimit} onClick={() => pick("maxTravel", m)}>
                {m} min
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-neutral-700">Budget</legend>
          <div className="grid grid-cols-4 gap-2">
            {BUDGETS.map((b) => (
              <button key={b.label} type="button" className={chip(b.value === budget)} aria-pressed={b.value === budget} aria-label={b.value === null ? "Any budget" : `Up to ${b.label}`} onClick={() => pick("budget", b.value)}>
                {b.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-neutral-700">Pace</legend>
          <div className="grid grid-cols-3 gap-2">
            {PACES.map((x) => (
              <button key={x.value} type="button" className={`${chip(x.value === pace)} whitespace-nowrap px-1 py-1.5 leading-tight`} aria-pressed={x.value === pace} aria-label={`${x.label}, up to ${x.stops} stops`} onClick={() => pick("pace", x.value)}>
                {x.label}
                <span className={`block text-xs font-normal ${x.value === pace ? "text-white/85" : "text-neutral-500"}`}>≤ {x.stops} stops</span>
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          {/* min-w-0 + appearance-none: iOS Safari gives time inputs a wide intrinsic width that overflows the grid column. */}
          <label className="min-w-0 text-sm font-semibold text-neutral-700">
            From
            <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1.5 block h-11 w-full min-w-0 appearance-none rounded-xl border border-neutral-300 bg-white px-3 text-left text-base font-normal" />
          </label>
          <label className="min-w-0 text-sm font-semibold text-neutral-700">
            Until
            <input type="time" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1.5 block h-11 w-full min-w-0 appearance-none rounded-xl border border-neutral-300 bg-white px-3 text-left text-base font-normal" />
          </label>
        </div>

        <div>
          <label htmlFor="plan-start" className="mb-1.5 block text-sm font-semibold text-neutral-700">
            Starting from
          </label>
          {here ? (
            <div className="flex h-12 items-center gap-2 rounded-xl border border-accent bg-accent-soft pr-1.5 pl-3.5 font-medium text-accent-strong">
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] flex-none" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" />
                <circle cx="12" cy="9" r="2.5" />
              </svg>
              <span className="flex-1 truncate">
                My location{here.accuracy ? <span className="text-[13px] font-normal opacity-80"> · within {here.accuracy} m</span> : null}
              </span>
              <button type="button" onClick={typeInstead} aria-label="Type a place instead" className="grid h-10 w-10 place-items-center rounded-lg">
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
          ) : (
            <input
              id="plan-start"
              type="text"
              placeholder="A neighborhood or address, e.g. UC San Diego"
              value={startText}
              onChange={(e) => setStartText(e.target.value)}
              className="h-12 w-full rounded-xl border border-neutral-300 px-4 text-base"
            />
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="submit" disabled={busy !== null} className="min-h-12 rounded-xl bg-accent px-3 font-medium text-white disabled:opacity-50">
              {busy === "planning" ? "Planning…" : "Make my plan"}
            </button>
            <button type="button" disabled={busy !== null} onClick={useMyLocation} className="min-h-12 whitespace-nowrap rounded-xl border border-neutral-300 bg-white px-2 text-[15px] font-medium disabled:opacity-50">
              {busy === "locating" ? "Finding you…" : "Use my location"}
            </button>
          </div>
          {locNote ? <LocationNote problem={locNote} onRetry={useMyLocation} onType={typeInstead} /> : null}
        </div>
      </form>

      {error ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      {plan ? (
        <section aria-label="Your plan" className="mt-6">
          {plan.stops && plan.stops.length > 0 ? (
            <>
              <h2 className="mb-3 text-lg font-semibold">Your day · {plan.stops.length} stops</h2>
              <ol className="space-y-3">
                {plan.stops.map((s) => (
                  <li key={s.id} className="rounded-2xl border border-neutral-200 bg-white p-4">
                    <p className="text-xs text-neutral-500">
                      {s.travel_min > 0 ? `${s.travel_min} min ${modeWord}` : "Right there"}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-accent">
                      {s.arrive} – {s.leave}
                      {SLOT_LABEL[s.slot] ? ` · ${SLOT_LABEL[s.slot]}` : ""}
                    </p>
                    <Link href={`/items/${s.id}`} className="mt-0.5 block text-base font-semibold">
                      {s.name}
                      {s.price_level ? <span className="ml-1.5 text-sm font-normal text-neutral-500">{"$".repeat(s.price_level)}</span> : null}
                    </Link>
                    {s.address ? <p className="text-sm text-neutral-600">{s.address}</p> : null}
                    {s.summary ? <p className="mt-1 text-sm text-neutral-700">{s.summary}</p> : null}
                    {!s.hours_known ? <p className="mt-1 text-xs text-amber-700">Opening hours unknown, check before you go.</p> : null}
                  </li>
                ))}
              </ol>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {plan.maps_url ? (
                  <a href={plan.maps_url} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center rounded-xl bg-accent px-3 font-medium text-white">
                    Open in Google Maps
                  </a>
                ) : null}
                <button type="button" onClick={copyList} className="min-h-12 rounded-xl border border-neutral-300 bg-white px-3 font-medium">
                  {copied ? "Copied!" : "Copy as list"}
                </button>
              </div>
            </>
          ) : (
            <p className="rounded-xl bg-neutral-100 p-4 text-sm text-neutral-700">
              {plan.considered === 0
                ? "No saved places with a map location yet. Save posts about one specific place, or open a save and tap Confirm location."
                : "None of your saved places fit this day. Try a longer time window, another day, a longer trip per stop, or a bigger budget."}
            </p>
          )}

          {plan.skipped && plan.skipped.length > 0 ? (
            <details className="mt-5 rounded-2xl border border-neutral-200 bg-white p-4">
              <summary className="cursor-pointer text-sm font-semibold">Not in this plan ({plan.skipped.length})</summary>
              <ul className="mt-2 space-y-1.5">
                {plan.skipped.map((s) => (
                  <li key={s.id} className="text-sm">
                    <span className="font-medium">{s.name}</span> <span className="text-neutral-500">· {s.reason}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {plan.without_location ? (
            <p className="mt-3 text-xs text-neutral-500">
              {plan.without_location} saved place{plan.without_location === 1 ? "" : "s"} could not be planned because {plan.without_location === 1 ? "it has" : "they have"} no map location yet.{" "}
              <Link href="/map" className="underline">
                Fix on the Map tab
              </Link>
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/** Short, iPhone-only help under the location button. Plain text with two small buttons. */
function LocationNote({ problem, onRetry, onType }: { problem: LocationProblem; onRetry: () => void; onType: () => void }) {
  const btn = "min-h-[34px] rounded-[10px] border bg-white px-3 text-[13px] font-medium";
  return (
    <div role="status" className="mt-2.5 flex gap-2 px-0.5 text-[13px] leading-snug text-neutral-600">
      <svg viewBox="0 0 24 24" className="mt-px h-4 w-4 flex-none text-neutral-400" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 8h.01" />
      </svg>
      <div>
        {problem === "blocked" ? (
          <>
            <p className="font-semibold text-neutral-900">Location is off for Linko</p>
            <p>
              <span className="font-semibold text-neutral-700">Settings › Privacy &amp; Security › Location Services › Safari Websites</span> › While Using the App.
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold text-neutral-900">Couldn&apos;t find you right now</p>
            <p>Your phone allowed location but didn&apos;t get a position in time (weak signal, or indoors).</p>
          </>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={onRetry} className={`${btn} border-accent text-accent`}>
            Try again
          </button>
          <button type="button" onClick={onType} className={`${btn} border-neutral-300 text-neutral-900`}>
            Type a place
          </button>
        </div>
      </div>
    </div>
  );
}
