"use client";

import { useState } from "react";
import { CategoryChip } from "@/components/chips";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  SUBCATEGORIES,
  SUBCATEGORIES_BY_CATEGORY,
  SUBCATEGORY_LABELS,
  isCategory,
  isSubcategory,
  type Category,
  type Subcategory,
} from "@/lib/taxonomy";

export type CategoryPatch = { category?: Category; subcategory?: Subcategory; category_confirmed: true };

type Props = {
  category: string | null;
  subcategory: string | null;
  confirmed: boolean;
  /** Writes the patch for this item. Never includes ai_category. */
  save: (patch: CategoryPatch) => Promise<void>;
};

/** "Looks right" confirms the AI's category; "Wrong category" lets the member pick another one. */
export function WrongCategory({ category, subcategory, confirmed, save }: Props) {
  const [editing, setEditing] = useState(false);
  const [cat, setCat] = useState<Category>(isCategory(category) ? category : "other");
  const [sub, setSub] = useState<Subcategory>(isSubcategory(subcategory) ? subcategory : "other");
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [done, setDone] = useState(confirmed);

  const subOptions = Array.from(new Set<Subcategory>([...SUBCATEGORIES_BY_CATEGORY[cat], ...(sub && !SUBCATEGORIES_BY_CATEGORY[cat].includes(sub) ? [sub] : [])]));

  async function run(patch: CategoryPatch) {
    setState("saving");
    try {
      await save(patch);
      setState("idle");
      setDone(true);
      setEditing(false);
    } catch {
      setState("error");
    }
  }

  function pickCategory(next: Category) {
    setCat(next);
    if (!SUBCATEGORIES_BY_CATEGORY[next].includes(sub)) setSub(SUBCATEGORIES_BY_CATEGORY[next][0]);
  }

  return (
    <section aria-labelledby="category-heading" className="rounded-2xl border border-neutral-200 p-4">
      <h2 id="category-heading" className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
        Category
      </h2>
      <div className="mt-2 flex items-center gap-2">
        <CategoryChip category={category} subcategory={subcategory} />
        {done ? <span className="text-sm text-neutral-600">Confirmed</span> : null}
      </div>

      {!editing ? (
        <div className="mt-3 flex gap-2">
          {!done ? (
            <button
              type="button"
              disabled={state === "saving"}
              onClick={() => run({ category_confirmed: true })}
              className="min-h-11 flex-1 rounded-xl border border-neutral-300 font-medium disabled:opacity-50"
            >
              Looks right
            </button>
          ) : null}
          <button type="button" onClick={() => setEditing(true)} className="min-h-11 flex-1 rounded-xl border border-neutral-300 font-medium">
            Wrong category
          </button>
        </div>
      ) : (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            run({ category: cat, subcategory: sub, category_confirmed: true });
          }}
        >
          <fieldset>
            <legend className="text-sm font-medium">What is it?</legend>
            <div className="mt-2 flex gap-2">
              {CATEGORIES.map((c) => (
                <label key={c} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border font-medium ${cat === c ? "border-accent bg-accent text-white" : "border-neutral-300"}`}>
                  <input type="radio" name="category" value={c} checked={cat === c} onChange={() => pickCategory(c)} className="sr-only" />
                  {CATEGORY_LABELS[c]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm font-medium">
            Subcategory
            <select
              value={sub}
              onChange={(e) => setSub(e.target.value as Subcategory)}
              className="mt-1 block h-11 w-full rounded-xl border border-neutral-300 bg-white px-3 text-base"
            >
              {subOptions.map((s) => (
                <option key={s} value={s}>
                  {SUBCATEGORY_LABELS[s]}
                </option>
              ))}
              {SUBCATEGORIES.filter((s) => !subOptions.includes(s)).length ? (
                <optgroup label="More">
                  {SUBCATEGORIES.filter((s) => !subOptions.includes(s)).map((s) => (
                    <option key={s} value={s}>
                      {SUBCATEGORY_LABELS[s]}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(false)} className="min-h-11 flex-1 rounded-xl border border-neutral-300 font-medium">
              Cancel
            </button>
            <button type="submit" disabled={state === "saving"} className="min-h-11 flex-1 rounded-xl bg-accent font-medium text-white disabled:opacity-50">
              {state === "saving" ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      )}
      {state === "error" ? <p role="alert" className="mt-2 text-sm text-red-700">Could not save. Please try again.</p> : null}
    </section>
  );
}
