"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Candidate = { google_place_id: string; name: string | null; address: string | null };
type Details = { address: string | null; open_now: boolean | null; weekday_descriptions: string[] };

/** One row of item_places, as the detail screen needs it. */
export type ItemPlace = {
  id: string;
  name: string;
  activity: string | null;
  when_text: string | null;
  google_place_id: string | null;
  location_confirmed: boolean;
};

/** Google's weekdayDescriptions start on Monday. */
export function todaysHours(weekdayDescriptions: string[], now = new Date()): string | null {
  if (weekdayDescriptions.length !== 7) return null;
  return weekdayDescriptions[(now.getDay() + 6) % 7] ?? null;
}

export function directionsUrl(placeName: string | null, placeId: string): string {
  const p = new URLSearchParams({ api: "1", destination: placeName ?? "Destination", destination_place_id: placeId });
  return `https://www.google.com/maps/dir/?${p}`;
}

/** What a place's location looks like to the member. */
export function locationState(p: Pick<ItemPlace, "google_place_id" | "location_confirmed">): "confirmed" | "matched" | "none" {
  if (p.location_confirmed && p.google_place_id) return "confirmed";
  if (p.google_place_id) return "matched";
  return "none";
}

const box = "rounded-2xl border border-neutral-200 p-4";
const button = "min-h-11 flex-1 rounded-xl border border-neutral-300 px-3 font-medium disabled:opacity-50";
const primary = "flex min-h-11 flex-1 items-center justify-center rounded-xl bg-accent px-3 font-medium text-white disabled:opacity-50";

export function PlacesSection({ itemId, places }: { itemId: string; places: ItemPlace[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <section aria-labelledby="places-heading" className="space-y-3">
      <h2 id="places-heading" className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
        {places.length > 1 ? `Places (${places.length})` : "Place"}
      </h2>
      {places.length === 0 ? (
        <p className={`${box} text-sm text-neutral-600`}>No place found in this post yet. Add the places it recommends below.</p>
      ) : (
        <ul className="space-y-3">
          {places.map((p) => (
            <li key={p.id}>
              <PlaceCard itemId={itemId} place={p} />
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <div className={box}>
          <h3 className="font-medium">Add a place from this post</h3>
          <PlaceSearch itemId={itemId} mode={{ kind: "add" }} onDone={() => setAdding(false)} />
          <button type="button" onClick={() => setAdding(false)} className="mt-3 min-h-11 w-full rounded-xl border border-neutral-300 font-medium">
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="min-h-11 w-full rounded-xl border border-dashed border-neutral-400 font-medium">
          + Add a place
        </button>
      )}
    </section>
  );
}

function PlaceCard({ itemId, place }: { itemId: string; place: ItemPlace }) {
  const router = useRouter();
  const state = locationState(place);
  const [details, setDetails] = useState<Details | null>(null);
  const [detailsState, setDetailsState] = useState<"idle" | "loading" | "unavailable">(place.google_place_id ? "loading" : "idle");
  const [mode, setMode] = useState<"view" | "search" | "edit" | "remove">("view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!place.google_place_id) return;
    let cancelled = false;
    fetch(`/api/items/${itemId}/places/${place.id}/details`)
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
  }, [itemId, place.id, place.google_place_id]);

  /** "Confirm location": the match Linko found is right. One tap, no search. */
  async function confirmMatch() {
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/items/${itemId}/places/${place.id}/confirm`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
    setBusy(false);
    if (r?.ok) router.refresh();
    else setError("Could not confirm the location. Please try again.");
  }

  async function remove() {
    setBusy(true);
    setError(null);
    const { error } = await createClient().from("item_places").delete().eq("id", place.id);
    setBusy(false);
    if (error) setError("Could not remove this place.");
    else router.refresh();
  }

  const today = details ? todaysHours(details.weekday_descriptions) : null;
  const label = place.activity ? `${place.activity} at ${place.name}` : place.name;

  return (
    <article aria-label={label} className={box} data-testid="place-card">
      {place.activity ? (
        <>
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Activity</p>
          <p className="font-medium">{place.activity}</p>
          <p className="text-sm text-neutral-700">at {place.name}</p>
        </>
      ) : (
        <p className="font-medium">{place.name}</p>
      )}
      {place.when_text ? <p className="text-sm text-neutral-700">When: {place.when_text}</p> : null}

      <p className="mt-1 text-sm text-neutral-600">
        {state === "confirmed" ? "Location confirmed" : state === "matched" ? "Linko found this location. Is it right?" : "No location yet"}
      </p>

      {place.google_place_id ? (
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

      {mode === "view" ? (
        <>
          <div className="mt-3 flex gap-2">
            {state === "matched" ? (
              <>
                <button type="button" onClick={confirmMatch} disabled={busy} className={primary}>
                  {busy ? "Saving…" : "Confirm location"}
                </button>
                <button type="button" onClick={() => setMode("search")} className={button}>
                  Change location
                </button>
              </>
            ) : state === "confirmed" ? (
              <>
                <a href={directionsUrl(place.name, place.google_place_id!)} target="_blank" rel="noopener noreferrer" className={primary}>
                  Directions
                </a>
                <button type="button" onClick={() => setMode("search")} className={button}>
                  Change location
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setMode("search")} className={button}>
                Find location
              </button>
            )}
          </div>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => setMode("edit")} className="min-h-11 flex-1 text-sm text-neutral-700 underline underline-offset-2">
              Edit name or time
            </button>
            <button type="button" onClick={() => setMode("remove")} className="min-h-11 flex-1 text-sm text-neutral-700 underline underline-offset-2">
              Remove
            </button>
          </div>
        </>
      ) : null}

      {mode === "search" ? (
        <>
          <PlaceSearch itemId={itemId} mode={{ kind: "change", placeId: place.id }} onDone={() => setMode("view")} />
          <button type="button" onClick={() => setMode("view")} className="mt-3 min-h-11 w-full rounded-xl border border-neutral-300 font-medium">
            Cancel
          </button>
        </>
      ) : null}

      {mode === "edit" ? <EditPlace place={place} onDone={() => setMode("view")} /> : null}

      {mode === "remove" ? (
        <div className="mt-3 rounded-xl bg-neutral-100 p-3">
          <p className="text-sm">Remove {place.name} from this save?</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={remove} disabled={busy} className={button}>
              Remove
            </button>
            <button type="button" onClick={() => setMode("view")} className={button}>
              Keep
            </button>
          </div>
        </div>
      ) : null}

      {error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : null}
    </article>
  );
}

function EditPlace({ place, onDone }: { place: ItemPlace; onDone: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(place.name);
  const [activity, setActivity] = useState(place.activity ?? "");
  const [when, setWhen] = useState(place.when_text ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("The place needs a name.");
    setSaving(true);
    const { error } = await createClient()
      .from("item_places")
      .update({ name: name.trim().slice(0, 200), activity: activity.trim().slice(0, 200) || null, when_text: when.trim().slice(0, 200) || null })
      .eq("id", place.id);
    setSaving(false);
    if (error) return setError("Could not save. Please try again.");
    onDone();
    router.refresh();
  }

  const input = "mt-1 h-11 w-full rounded-xl border border-neutral-300 px-3 text-base";
  return (
    <form onSubmit={save} className="mt-3 space-y-2 border-t border-neutral-200 pt-3">
      <label className="block text-sm font-medium">
        Place name
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </label>
      <label className="block text-sm font-medium">
        Activity (optional)
        <input value={activity} onChange={(e) => setActivity(e.target.value)} placeholder="e.g. Holiday night market" className={input} />
      </label>
      <label className="block text-sm font-medium">
        Date or time (optional)
        <input value={when} onChange={(e) => setWhen(e.target.value)} placeholder="e.g. Sat Dec 6, 5-10 pm" className={input} />
      </label>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className={primary}>
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onDone} className={button}>
          Cancel
        </button>
      </div>
    </form>
  );
}

type SearchMode = { kind: "change"; placeId: string } | { kind: "add" };

/**
 * Search Google for a place. "change": pick the right place for one of the
 * save's places (opens with results for its stored name). "add": add another
 * place from the post, with an optional activity name and time.
 * Pasting works into the box, and the Paste button reads the clipboard
 * (the phone asks first), including Google Maps share links.
 */
export function PlaceSearch({ itemId, mode, onDone }: { itemId: string; mode: SearchMode; onDone: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [searched, setSearched] = useState<string | null>(null);
  const [activity, setActivity] = useState("");
  const [when, setWhen] = useState("");
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "saving">(mode.kind === "change" ? "loading" : "idle");
  const [error, setError] = useState<string | null>(null);
  const [canPaste, setCanPaste] = useState(false);
  const inputId = mode.kind === "change" ? `place-q-${mode.placeId}` : "place-q-new";

  async function load(query: string | null) {
    setState("loading");
    setError(null);
    try {
      const url = `/api/items/${itemId}/place-candidates`;
      const placeId = mode.kind === "change" ? mode.placeId : undefined;
      const r = query
        ? await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q: query, place_id: placeId }) })
        : await fetch(`${url}?place=${encodeURIComponent(placeId ?? "")}`);
      const body = await r.json();
      if (r.ok && body.ok) {
        setCandidates(body.candidates);
        setSearched(body.query ?? query);
      } else setError(body.error ?? "Place search is not available right now.");
    } catch {
      setError("Place search is not available right now.");
    }
    setState("idle");
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature check after hydration (no clipboard on the server)
    setCanPaste(typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function");
    // Change: show results for the stored name straight away.
    if (mode.kind === "change") void load(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function pasteFromClipboard() {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) return setError("The clipboard is empty.");
      setQ(text);
      void load(text);
    } catch {
      setError("Could not read the clipboard. Press and hold the box, then tap Paste.");
    }
  }

  async function choose(c: Candidate) {
    setState("saving");
    setError(null);
    const r =
      mode.kind === "change"
        ? await fetch(`/api/items/${itemId}/places/${mode.placeId}/confirm`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ google_place_id: c.google_place_id }),
          }).catch(() => null)
        : await fetch(`/api/items/${itemId}/places`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            // The name is the member's own text (what they searched for), not Google's.
            body: JSON.stringify({ google_place_id: c.google_place_id, name: searched || q, activity, when }),
          }).catch(() => null);
    if (r?.ok) {
      onDone();
      router.refresh();
    } else {
      const body = await r?.json().catch(() => null);
      setError(body?.error ?? "Could not save the location. Please try again.");
      setState("idle");
    }
  }

  const input = "h-11 w-full rounded-xl border border-neutral-300 px-3 text-base";
  return (
    <div className="mt-3 border-t border-neutral-200 pt-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) void load(q.trim());
        }}
      >
        <label htmlFor={inputId} className="text-sm font-medium">
          Place name, address or Google Maps link
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id={inputId}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Type or paste"
            className="h-11 min-w-0 flex-1 rounded-xl border border-neutral-300 px-3 text-base"
          />
          {canPaste ? (
            <button type="button" onClick={pasteFromClipboard} className="min-h-11 rounded-xl border border-neutral-300 px-3 font-medium">
              Paste
            </button>
          ) : null}
        </div>
        <button type="submit" disabled={!q.trim() || state !== "idle"} className="mt-2 min-h-11 w-full rounded-xl border border-neutral-300 font-medium disabled:opacity-50">
          Search
        </button>
      </form>

      {mode.kind === "add" ? (
        <div className="mt-3 space-y-2">
          <label className="block text-sm font-medium">
            Activity (optional)
            <input value={activity} onChange={(e) => setActivity(e.target.value)} placeholder="e.g. Holiday night market" className={`mt-1 ${input}`} />
          </label>
          <label className="block text-sm font-medium">
            Date or time (optional)
            <input value={when} onChange={(e) => setWhen(e.target.value)} placeholder="e.g. Sat Dec 6, 5-10 pm" className={`mt-1 ${input}`} />
          </label>
        </div>
      ) : null}

      {state === "loading" ? <p className="mt-3 text-sm text-neutral-500" role="status">Searching…</p> : null}
      {error ? <p role="alert" className="mt-3 text-sm text-neutral-700">{error}</p> : null}
      {candidates && state !== "loading" ? (
        candidates.length === 0 ? (
          <p className="mt-3 text-sm text-neutral-600">No places found. Try the name as it appears on the sign, plus the area.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            <li className="text-sm text-neutral-600">Tap the right one:</li>
            {candidates.map((c) => (
              <li key={c.google_place_id}>
                <button
                  type="button"
                  disabled={state === "saving"}
                  onClick={() => choose(c)}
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
