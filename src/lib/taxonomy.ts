// Locked v1 taxonomy. See CLAUDE.md "Locked decisions". Do not change without the team.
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

/** Subcategories offered first for each category when a member corrects one. Any subcategory stays valid. */
export const SUBCATEGORIES_BY_CATEGORY: Record<Category, Subcategory[]> = {
  place: ["food", "cafe", "shopping", "activity", "outdoors", "event", "other"],
  learn: ["recipe", "tutorial", "book_show", "tip", "other"],
  other: ["inspiration", "event", "tip", "other"],
};
