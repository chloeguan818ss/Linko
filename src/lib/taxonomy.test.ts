import { describe, expect, it } from "vitest";
import { CATEGORIES, SUBCATEGORIES, SUBCATEGORIES_BY_CATEGORY, fitSubcategory, isCategory, isSubcategory, isValidPair } from "./taxonomy";

describe("taxonomy", () => {
  it("has exactly the three locked categories", () => {
    expect([...CATEGORIES]).toEqual(["place", "learn", "other"]);
  });

  it("treats food as a subcategory, never a category", () => {
    expect(isCategory("food")).toBe(false);
    expect(isSubcategory("food")).toBe(true);
  });

  it("rejects unknown values", () => {
    expect(isCategory("restaurant")).toBe(false);
    expect(isSubcategory("recipes")).toBe(false);
    expect(isSubcategory(undefined)).toBe(false);
  });

  it("puts every subcategory under at least one category, with other as the fallback everywhere", () => {
    const used = new Set(Object.values(SUBCATEGORIES_BY_CATEGORY).flat());
    expect([...SUBCATEGORIES].filter((s) => !used.has(s))).toEqual([]);
    for (const c of CATEGORIES) expect(SUBCATEGORIES_BY_CATEGORY[c]).toContain("other");
  });

  it("accepts only pairs from the two-layer table", () => {
    expect(isValidPair("place", "cafe")).toBe(true);
    expect(isValidPair("learn", "recipe")).toBe(true);
    expect(isValidPair("other", "inspiration")).toBe(true);
    expect(isValidPair("place", "recipe")).toBe(false);
    expect(isValidPair("learn", "food")).toBe(false);
    expect(isValidPair("other", "event")).toBe(false);
    expect(isValidPair("food", "food")).toBe(false);
  });

  it("falls back to other for a subcategory outside its category", () => {
    expect(fitSubcategory("place", "recipe")).toBe("other");
    expect(fitSubcategory("learn", "tip")).toBe("tip");
    expect(fitSubcategory("other", null)).toBe("other");
  });
});
