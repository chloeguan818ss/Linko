"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { dayOptions } from "./days";

type Mode = "driving" | "transit" | "walking" | "bicycling";
const MODES: { value: Mode; label: string; word: string }[] = [
  { value: "driving", label: "Car", word: "by car" },
  { value: "transit", label: "Transit", word: "by transit" },
  { value: "walking", label: "Walk", word: "walk" },
  { value: "bicycling", label: "Bike", word: "by bike" },
];
const SLOT_LABEL: Record<string, string> = { lunch: "Lunch", dinner: "Dinner", cafe: "Coffee break", activity: "" };

export type PlanRequest = {
  date: string;
  start: { lat: number; lng: number } | { query: string };
  mode: Mode;
  from: string;
  to: string;
};
export type PlanResponse = {
  ok: boolean;
  error?: string;
  considered?: number;
  without_location?: number;
  stops?: { id: string; item_id: string; name: string; address: string | null; subcategory: string | null; summary: string | null; slot: string; arrive: string; leave: string; travel_min: number; hours_known: boolean }[];
  skipped?: { id: string; item_id: string; name: string; reason: string }[];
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

function getPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("no geolocation"));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      reject,
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  });
}

export function PlanScreen({
  requestPlan = postPlan,
  locate = getPosition,
  now,
}: {
  requestPlan?: (req: PlanRequest) => Promise<PlanResponse>;
  locate?: () => Promise<{ lat: number; lng: number }>;
  now?: Date;
}) {
  const days = useMemo(() => dayOptions(now), [now]);
  const [date, setDate] = useState(days[0].date);
  const [startText, setStartText] = useState("");
  const [mode, setMode] = useState<Mode>("driving");
  const [from, setFrom] = useState("10:00");
  const [to, setTo] = useState("21:00");
  const [busy, setBusy] = useState<null | "locating" | "planning">(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [copied, setCopied] = useState(false);

  async function run(start: PlanRequest["start"]) {
    setBusy("planning");
    setError(null);
    setPlan(null);
    setCopied(false);
    try {
      const r = await requestPlan({ date, start, mode, from, to });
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
    try {
      const pos = await locate();
      await run(pos);
    } catch {
      setBusy(null);
      setError("Couldn't get your location. Type a starting area instead.");
    }
  }

  function submitTyped(e: React.FormEvent) {
    e.preventDefault();
    if (!startText.trim()) {
      setError("Type a starting area, or use your current location.");
      return;
    }
    void run({ query: startText.trim() });
  }

  async function copyList() {
    if (!plan?.stops) return;
    const day = days.find((d) => d.date === date)?.label ?? date;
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
  const chip = (on: boolean) =>
    `min-h-11 rounded-xl border px-3 text-sm font-medium ${on ? "border-accent bg-accent text-white" : "border-neutral-300 bg-white text-neutral-800"}`;

  return (
    <div>
      <h1 className="mb-1 text-xl font-semibold">Plan a day</h1>
      <p className="mb-4 text-sm text-neutral-600">Linko picks a few of your saved places that fit your day: meals at meal times, close to each other, and open when you get there.</p>

      <form onSubmit={submitTyped} aria-label="Plan options" className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-4">
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-neutral-700">Day</legend>
          <div className="flex flex-wrap gap-2">
            {days.map((d) => (
              <button key={d.date} type="button" className={chip(d.date === date)} aria-pressed={d.date === date} onClick={() => setDate(d.date)}>
                {d.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-neutral-700">Getting around</legend>
          <div className="grid grid-cols-4 gap-2">
            {MODES.map((m) => (
              <button key={m.value} type="button" className={chip(m.value === mode)} aria-pressed={m.value === mode} onClick={() => setMode(m.value)}>
                {m.label}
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
          <input
            id="plan-start"
            type="text"
            placeholder="A neighborhood or address, e.g. UC San Diego"
            value={startText}
            onChange={(e) => setStartText(e.target.value)}
            className="h-12 w-full rounded-xl border border-neutral-300 px-4 text-base"
          />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="submit" disabled={busy !== null} className="min-h-12 rounded-xl bg-accent px-3 font-medium text-white disabled:opacity-50">
              {busy === "planning" ? "Planning…" : "Make my plan"}
            </button>
            <button type="button" disabled={busy !== null} onClick={useMyLocation} className="min-h-12 whitespace-nowrap rounded-xl border border-neutral-300 bg-white px-2 text-[15px] font-medium disabled:opacity-50">
              {busy === "locating" ? "Finding you…" : "Use my location"}
            </button>
          </div>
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
                    <Link href={`/items/${s.item_id}`} className="mt-0.5 block text-base font-semibold">
                      {s.name}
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
                ? "No saved places with a map location yet. Open a place save and tap Confirm location or Find location."
                : "None of your saved places fit this day. Try a longer time window, another day, or a different way of getting around."}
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
