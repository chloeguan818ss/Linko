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
    { id: "more", label: "More", items: (items ?? []).filter((i) => !known.has(i.subcategory ?? "")) },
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
                    <li key={item.id} className="space-y-1">
                      <SaveCard item={item} />
                      <label className="flex items-center justify-end gap-2 text-sm text-neutral-600">
                        Status
                        <select
                          value={item.plan_status ?? "saved"}
                          onChange={(e) => setStatus(item.id!, e.target.value)}
                          className="h-11 rounded-xl border border-neutral-300 bg-white px-3 text-base text-neutral-900"
                        >
                          {Object.entries(PLAN_STATUS_LABELS).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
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
