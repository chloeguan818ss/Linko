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
