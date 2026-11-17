"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type Candidate = { google_place_id: string; name: string | null; address: string | null };
type Details = { address: string | null; open_now: boolean | null; weekday_descriptions: string[] };

/** Google's weekdayDescriptions start on Monday. */
export function todaysHours(weekdayDescriptions: string[], now = new Date()): string | null {
  if (weekdayDescriptions.length !== 7) return null;
  return weekdayDescriptions[(now.getDay() + 6) % 7] ?? null;
}

export function directionsUrl(placeName: string | null, placeId: string): string {
  const p = new URLSearchParams({ api: "1", destination: placeName ?? "Destination", destination_place_id: placeId });
  return `https://www.google.com/maps/dir/?${p}`;
}

type Props = {
  itemId: string;
  placeName: string | null;
  googlePlaceId: string | null;
  locationConfirmed: boolean;
};

export function PlaceSection({ itemId, placeName, googlePlaceId, locationConfirmed }: Props) {
  const [details, setDetails] = useState<Details | null>(null);
  const [detailsState, setDetailsState] = useState<"idle" | "loading" | "unavailable">(googlePlaceId ? "loading" : "idle");
  const [choosing, setChoosing] = useState(false);

  useEffect(() => {
    if (!googlePlaceId) return;
    let cancelled = false;
    fetch(`/api/items/${itemId}/place`)
      .then(async (r) => {
        const body = await r.json();
        if (cancelled) return;
        if (r.ok && body.ok) {
          setDetails(body.place);
          setDetailsState("idle");
        } else setDetailsState("unavailable");
      })
      .catch(() => !cancelled && setDetailsState("unavailable"));
    return () => {
      cancelled = true;
    };
  }, [itemId, googlePlaceId]);

  const today = details ? todaysHours(details.weekday_descriptions) : null;
  const canDirect = locationConfirmed && Boolean(googlePlaceId);

  return (
    <section aria-labelledby="place-heading" className="rounded-2xl border border-neutral-200 p-4">
      <h2 id="place-heading" className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
        Place
      </h2>
      <p className="mt-1 font-medium">{placeName ?? "No place name yet"}</p>
      {!locationConfirmed ? <p className="text-sm text-neutral-600">Location not confirmed yet.</p> : null}

      {googlePlaceId ? (
        detailsState === "loading" ? (
          <p className="mt-2 text-sm text-neutral-500" role="status">Loading address and hours…</p>
        ) : detailsState === "unavailable" ? (
          <p className="mt-2 text-sm text-neutral-600">Address and opening hours are not available right now.</p>
        ) : details ? (
          <div className="mt-2 space-y-1 text-sm">
            {details.address ? <p>{details.address}</p> : null}
            {today ? <p>Today: {today.replace(/^[A-Za-z]+:\s*/, "")}</p> : <p className="text-neutral-600">No opening hours listed.</p>}
            {details.open_now !== null ? <p className="font-medium">{details.open_now ? "Open now" : "Closed now"}</p> : null}
            <p className="text-xs text-neutral-500">Place details from Google</p>
          </div>
        ) : null
      ) : null}

      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => setChoosing((c) => !c)} className="min-h-11 flex-1 rounded-xl border border-neutral-300 font-medium">
          {locationConfirmed ? "Change location" : "Confirm location"}
        </button>
        {canDirect ? (
          <a
            href={directionsUrl(placeName, googlePlaceId!)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-accent font-medium text-white"
          >
            Directions
          </a>
        ) : (
          <button type="button" disabled title="Confirm the location first" className="min-h-11 flex-1 rounded-xl bg-neutral-200 font-medium text-neutral-500">
            Directions
          </button>
        )}
      </div>
      {!canDirect ? <p className="mt-1 text-xs text-neutral-500">Directions open once the location is confirmed.</p> : null}
      {choosing ? <ConfirmLocation itemId={itemId} hasPlaceName={Boolean(placeName)} onDone={() => setChoosing(false)} /> : null}
    </section>
  );
}

function ConfirmLocation({ itemId, hasPlaceName, onDone }: { itemId: string; hasPlaceName: boolean; onDone: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "saving">(hasPlaceName ? "loading" : "idle");
  const [error, setError] = useState<string | null>(null);

  async function load(query: string | null) {
    setState("loading");
    setError(null);
    try {
      const url = `/api/items/${itemId}/place-candidates`;
      const r = query
        ? await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q: query }) })
        : await fetch(url);
      const body = await r.json();
      if (r.ok && body.ok) setCandidates(body.candidates);
      else setError(body.error ?? "Place search is not available right now.");
    } catch {
      setError("Place search is not available right now.");
    }
    setState("idle");
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch the stored name's candidates once on open
    if (hasPlaceName) load(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function choose(placeId: string) {
    setState("saving");
    setError(null);
    const r = await fetch(`/api/items/${itemId}/confirm-location`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ google_place_id: placeId }),
    });
    if (r.ok) {
      onDone();
      router.refresh();
    } else {
      setError("Could not save the location. Please try again.");
      setState("idle");
    }
  }

  return (
    <div className="mt-4 border-t border-neutral-200 pt-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) load(q.trim());
        }}
        className="flex gap-2"
      >
        <label htmlFor="place-q" className="sr-only">
          Place name
        </label>
        <input
          id="place-q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Type the place name"
          className="h-11 min-w-0 flex-1 rounded-xl border border-neutral-300 px-3 text-base"
        />
        <button type="submit" className="min-h-11 rounded-xl border border-neutral-300 px-4 font-medium">
          Search
        </button>
      </form>
      {state === "loading" ? <p className="mt-3 text-sm text-neutral-500" role="status">Searching…</p> : null}
      {error ? <p role="alert" className="mt-3 text-sm text-neutral-700">{error}</p> : null}
      {candidates && state !== "loading" ? (
        candidates.length === 0 ? (
          <p className="mt-3 text-sm text-neutral-600">No places found. Try the name as it appears on the sign.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {candidates.map((c) => (
              <li key={c.google_place_id}>
                <button
                  type="button"
                  disabled={state === "saving"}
                  onClick={() => choose(c.google_place_id)}
                  className="min-h-11 w-full rounded-xl border border-neutral-300 px-3 py-2 text-left disabled:opacity-50"
                >
                  <span className="block font-medium">{c.name}</span>
                  <span className="block text-sm text-neutral-600">{c.address}</span>
                </button>
              </li>
            ))}
            <li className="text-xs text-neutral-500">Results from Google</li>
          </ul>
        )
      ) : null}
    </div>
  );
}
