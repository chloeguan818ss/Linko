import { CATEGORY_LABELS, SUBCATEGORY_LABELS, isCategory, isSubcategory } from "@/lib/taxonomy";

export function CategoryChip({ category, subcategory }: { category: string | null; subcategory?: string | null }) {
  if (!isCategory(category)) return null;
  const sub = subcategory && isSubcategory(subcategory) ? SUBCATEGORY_LABELS[subcategory] : null;
  return (
    <span className="inline-flex items-center rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-strong">
      {CATEGORY_LABELS[category]}
      {sub ? ` · ${sub}` : ""}
    </span>
  );
}

export function NeedsInputBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-neutral-900 px-2 py-0.5 text-xs font-semibold text-white">
      <span aria-hidden>!</span> Needs input
    </span>
  );
}
