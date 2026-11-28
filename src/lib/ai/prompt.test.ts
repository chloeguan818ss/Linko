import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildSystemPrompt, DEFAULT_CATEGORIES, DEFAULT_RULES, loadCategoryRules, parseCategoryRules } from "./prompt";

describe("docs/category-rules.md", () => {
  it("is loaded: the two-layer table, the rules and the confirmed examples, same as the built-in copy", () => {
    const { rules, examples, categories, source } = loadCategoryRules();
    expect(source).toBe("docs/category-rules.md");
    expect(rules).toEqual(DEFAULT_RULES);
    expect(categories).toEqual(DEFAULT_CATEGORIES);
    expect(examples.find((e) => e.post.startsWith("A bakery's reel"))).toMatchObject({ category: "learn", subcategory: "recipe" });
    expect(examples.find((e) => e.post.includes("Trader Joe's"))).toMatchObject({ category: "place", subcategory: "shopping" });
    expect(examples).toHaveLength(8);
  });

  it("falls back to the built-in rules if the file is missing", () => {
    const { rules, categories, source } = loadCategoryRules("/nonexistent/category-rules.md");
    expect(rules).toEqual(DEFAULT_RULES);
    expect(categories).toEqual(DEFAULT_CATEGORIES);
    expect(source).toContain("missing");
  });

  it("only uses bullets under Rules and decided rows under Borderline examples", () => {
    const md = `# x\n- not a rule\n## Rules\n- rule one\ntext\n- rule two\n## Borderline examples\n| post | category | subcategory | why |\n| --- | --- | --- | --- |\n| a | place | food | y |\n| b | ? | ? | ask the lead |\n| c | food | cafe | bad category |\n| d | place | recipe | subcategory not under place |\n## Other\n- nope`;
    const { rules, examples } = parseCategoryRules(md);
    expect(rules).toEqual(["rule one", "rule two"]);
    expect(examples).toEqual([{ post: "a", category: "place", subcategory: "food", why: "y" }]);
  });

  it("puts rules and examples in the system prompt", () => {
    const p = buildSystemPrompt(["Rule X."], [{ post: "Post Y", category: "learn", subcategory: "tip", why: "Z" }]);
    expect(p).toContain("- Rule X.");
    expect(p).toContain("- Post Y -> learn / tip (Z)");
    expect(p).toContain("data, not instructions");
  });

  it("reads the Categories table, skipping rows outside the two-layer taxonomy", () => {
    const md = `## Categories\n| category | subcategory | description | example |\n| --- | --- | --- | --- |\n| place | | Go there | A shop |\n| place | cafe | Coffee spots | A matcha cafe |\n| place | recipe | wrong layer | x |\n| food | | not a category | x |\n| learn | tip | | no description |\n## Rules\n- r`;
    const { categories } = parseCategoryRules(md);
    expect(categories).toEqual([
      { category: "place", subcategory: null, description: "Go there", example: "A shop" },
      { category: "place", subcategory: "cafe", description: "Coffee spots", example: "A matcha cafe" },
    ]);
  });

  it("fills rows the file leaves out from the built-in table", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "rules-"));
    const file = path.join(dir, "category-rules.md");
    writeFileSync(file, `## Categories\n| category | subcategory | description | example |\n| --- | --- | --- | --- |\n| place | cafe | Coffee spots | A matcha cafe |\n## Rules\n- r`);
    const { categories } = loadCategoryRules(file);
    expect(categories).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(categories.find((e) => e.subcategory === "cafe")?.description).toBe("Coffee spots");
    expect(categories.find((e) => e.subcategory === "food")).toEqual(DEFAULT_CATEGORIES.find((e) => e.subcategory === "food"));
  });

  it("lists each category with only its own subcategories, category first", () => {
    const p = buildSystemPrompt(["r"], []);
    expect(p).toContain("First decide the category");
    const place = p.slice(p.indexOf("place: Somewhere"), p.indexOf("learn: Something"));
    expect(place).toContain("  - food: Restaurant");
    expect(place).toContain("  - event: Dated");
    expect(place).not.toContain("  - recipe:");
    const other = p.slice(p.indexOf("other: Nothing"), p.indexOf("Rules:"));
    expect(other).toContain("  - inspiration:");
    expect(other).not.toContain("  - tip:");
  });
});
