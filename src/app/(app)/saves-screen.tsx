"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { SaveCard, SkeletonCard } from "@/components/save-card";
import { EmptyState, ErrorState, ListLoading } from "@/components/states";
import { needsInput } from "@/lib/format";
import { supabaseSavesSource, type SaveCardData, type SavesSource } from "@/lib/saves";
import { PasteLink, type SaveLinkResponse } from "./paste-link";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "place", label: "Places" },
  { id: "learn", label: "Things to Learn" },
  { id: "needs_input", label: "Needs input" },
] as const;
type FilterId = (typeof FILTERS)[number]["id"];

export const SEARCH_DEBOUNCE_MS = 250;
export const REFRESH_WHILE_PROCESSING_MS = 5000;

function matchesFilter(item: SaveCardData, filter: FilterId): boolean {
  if (filter === "all") return true;
  if (filter === "needs_input") return needsInput(item.effective_status);
  return item.category === filter;
}

export function SavesScreen({ source: injected, saveLink }: { source?: SavesSource; saveLink?: (link: string) => Promise<SaveLinkResponse> }) {
  const source = useMemo(() => injected ?? supabaseSavesSource(), [injected]);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");
  const [items, setItems] = useState<SaveCardData[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async (q: string) => (q ? source.search(q) : source.list()), [source]);

  useEffect(() => {
    let cancelled = false;
    load(debounced)
      .then((rows) => {
        if (cancelled) return;
        setItems(rows);
        setError(null);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load your saves.");
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, load, reloads]);

  const anyProcessing = items?.some((i) => i.effective_status === "processing") ?? false;
  useEffect(() => {
    if (!anyProcessing) return;
    const t = setTimeout(() => setReloads((n) => n + 1), REFRESH_WHILE_PROCESSING_MS);
    return () => clearTimeout(t);
  }, [anyProcessing, items]);

  const shown = (items ?? []).filter((i) => matchesFilter(i, filter));
  const searching = debounced.length > 0;

  return (
    <div>
      <h1 className="sr-only">Saves</h1>
      <PasteLink onSaved={() => setReloads((n) => n + 1)} save={saveLink} />
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="search" className="sr-only">
          Search your saves
        </label>
        <input
          id="search"
          type="search"
          inputMode="search"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Search your saves"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-12 w-full rounded-xl border border-neutral-300 bg-neutral-50 px-4 text-base outline-none focus:border-accent focus:bg-white"
        />
      </form>

      <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1" role="group" aria-label="Filter">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`min-h-11 shrink-0 rounded-full border px-3 text-sm font-medium ${
              filter === f.id ? "border-accent bg-accent text-white" : "border-neutral-300 bg-white text-neutral-700"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <h2 className="mt-5 mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-500">
        {searching ? "Results" : "Recent saves"}
      </h2>

      {error && items === null ? (
        <ErrorState message={error} onRetry={() => setReloads((n) => n + 1)} />
      ) : items === null ? (
        <ListLoading label="Loading saves" />
      ) : shown.length === 0 ? (
        searching ? (
          <EmptyState title="No saves found. Try another keyword." />
        ) : items.length === 0 ? (
          <EmptyState
            title="No saves yet"
            body="Paste an Instagram or TikTok link above. To save straight from the share button on your iPhone, set up the Shortcut (optional)."
            action={{ href: "/setup", label: "Set up the Shortcut" }}
          />
        ) : (
          <EmptyState title="Nothing here yet" body="No saves match this filter." />
        )
      ) : (
        <ul className="space-y-3" aria-live="polite">
          {shown.map((item) => (
            <li key={item.id}>{item.effective_status === "processing" ? <SkeletonCard /> : <SaveCard item={item} />}</li>
          ))}
        </ul>
      )}
      {error && items !== null ? <p role="alert" className="mt-3 text-sm text-neutral-600">{error} Showing the last list.</p> : null}
    </div>
  );
}
