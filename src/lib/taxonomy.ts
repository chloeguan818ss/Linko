// Locked v1 taxonomy, two layers. See CLAUDE.md "Locked decisions". Do not change without the team.
export const CATEGORIES = ["place", "learn", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const SUBCATEGORIES = [
  "food",
  "cafe",
  "shopping",
  "activity",
  "outdoors",
  "event",
  "recipe",
  "tutorial",
  "book_show",
  "tip",
  "inspiration",
  "other",
] as const;
export type Subcategory = (typeof SUBCATEGORIES)[number];

export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);
}

export function isSubcategory(value: unknown): value is Subcategory {
  return typeof value === "string" && (SUBCATEGORIES as readonly string[]).includes(value);
}

export const CATEGORY_LABELS: Record<Category, string> = {
  place: "Place",
  learn: "Learn",
  other: "Other",
};

export const SUBCATEGORY_LABELS: Record<Subcategory, string> = {
  food: "Food",
  cafe: "Cafe",
  shopping: "Shopping",
  activity: "Activity",
  outdoors: "Outdoors",
  event: "Event",
  recipe: "Recipe",
  tutorial: "Tutorial",
  book_show: "Book or show",
  tip: "Tip",
  inspiration: "Inspiration",
  other: "Other",
};

/**
 * Two layers (team decision 2026-11-26): every subcategory belongs to one or
 * more categories, and a save's (category, subcategory) pair must be one of
 * these. "other" is the fallback inside every category. The descriptions and
 * examples the AI sees live in docs/category-rules.md ("Categories" table).
 */
export const SUBCATEGORIES_BY_CATEGORY: Record<Category, readonly Subcategory[]> = {
  place: ["food", "cafe", "shopping", "activity", "outdoors", "event", "other"],
  learn: ["recipe", "tutorial", "tip", "book_show", "other"],
  other: ["inspiration", "other"],
};

/** True when the subcategory belongs to the category. */
export function isValidPair(category: unknown, subcategory: unknown): boolean {
  return isCategory(category) && isSubcategory(subcategory) && SUBCATEGORIES_BY_CATEGORY[category].includes(subcategory);
}

/** The subcategory if it belongs to the category, otherwise that category's fallback "other". */
export function fitSubcategory(category: Category, subcategory: unknown): Subcategory {
  return isValidPair(category, subcategory) ? (subcategory as Subcategory) : "other";
}
