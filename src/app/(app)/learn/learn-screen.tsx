"use client";

import { useCallback, useEffect, useState } from "react";
import { SaveCard } from "@/components/save-card";
import { EmptyState, ErrorState, ListLoading } from "@/components/states";
import { PLAN_STATUS_LABELS } from "@/lib/format";
import { CARD_COLUMNS, type SaveCardData } from "@/lib/saves";
import { createClient } from "@/lib/supabase/client";

const GROUPS = [
  { id: "recipe", label: "Recipes" },
  { id: "tutorial", label: "Tutorials" },
  { id: "book_show", label: "Books and shows" },
  { id: "tip", label: "Tips" },
] as const;

export function LearnScreen() {
  const [items, setItems] = useState<SaveCardData[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const { data, error } = await createClient()
      .from("saved_items_view")
      .select(CARD_COLUMNS)
      .eq("category", "learn")
      .order("saved_at", { ascending: false });
    if (error) setError("Could not load your saves.");
    else setItems((data ?? []) as SaveCardData[]);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    void load();
  }, [load]);

  async function setStatus(id: string, plan_status: string) {
    setItems((list) => list?.map((i) => (i.id === id ? { ...i, plan_status } : i)) ?? null);
    const { error } = await createClient()
      .from("saved_items")
      .update({ plan_status, completed_at: plan_status === "done" ? new Date().toISOString() : null })
      .eq("id", id);
    if (error) {
      setError("Could not update the status.");
      void load();
    }
  }

  const known = new Set<string>(GROUPS.map((g) => g.id));
  const groups = [
    ...GROUPS.map((g) => ({ ...g, items: (items ?? []).filter((i) => i.subcategory === g.id) })),
    { id: "other", label: "Other", items: (items ?? []).filter((i) => !known.has(i.subcategory ?? "")) },
  ].filter((g) => g.items.length > 0);

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">Things to Learn</h1>
      <div className="mt-4">
        {error && items === null ? (
          <ErrorState message={error} onRetry={load} />
        ) : items === null ? (
          <ListLoading label="Loading things to learn" />
        ) : groups.length === 0 ? (
          <EmptyState title="Nothing to learn yet" body="Recipes, tutorials, books and tips you save show up here." />
        ) : (
          <div className="space-y-6">
            {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
            {groups.map((g) => (
              <section key={g.id} aria-labelledby={`g-${g.id}`}>
                <h2 id={`g-${g.id}`} className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-500">
                  {g.label} ({g.items.length})
                </h2>
                <ul className="space-y-3">
                  {g.items.map((item) => (
                    <li key={item.id} className="relative">
                      <SaveCard item={item} hideCategory reserveCorner />
                      <StatusPill value={item.plan_status ?? "saved"} onChange={(v) => setStatus(item.id!, v)} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const PILL_STYLE: Record<string, string> = {
  saved: "border-neutral-300 bg-white text-neutral-700",
  scheduled: "border-amber-300 bg-amber-50 text-amber-800",
  done: "border-accent bg-accent-soft text-accent-strong",
};

/**
 * Want to / In progress / Done, shown as a small pill in the card's bottom-right corner.
 * A real <select> (invisible, covering a 44 px tap area) opens the phone's own picker.
 * It sits beside the card's link, not inside it, so changing it never opens the save.
 */
function StatusPill({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="absolute bottom-1.5 right-1.5 flex h-11 items-center px-1.5">
      <span
        aria-hidden
        className={`pointer-events-none inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium ${PILL_STYLE[value] ?? PILL_STYLE.saved}`}
      >
        {value === "done" ? "✓ " : ""}
        {PLAN_STATUS_LABELS[value] ?? PLAN_STATUS_LABELS.saved}
        <svg viewBox="0 0 20 20" className="h-3 w-3" fill="currentColor">
          <path d="M5.5 7.5L10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.8" fill="none" />
        </svg>
      </span>
      <select
        aria-label="Status"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0"
      >
        {Object.entries(PLAN_STATUS_LABELS).map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
