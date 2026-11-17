import { describe, expect, it } from "vitest";
import { CATEGORIES, isCategory, isSubcategory } from "./taxonomy";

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
});
