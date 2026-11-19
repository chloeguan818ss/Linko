import { describe, expect, it } from "vitest";
import { buildSystemPrompt, DEFAULT_RULES, loadCategoryRules, parseCategoryRules } from "./prompt";

describe("docs/category-rules.md", () => {
  it("is loaded: all locked rules plus the decided examples, open ones skipped", () => {
    const { rules, examples, source } = loadCategoryRules();
    expect(source).toBe("docs/category-rules.md");
    expect(rules).toEqual(DEFAULT_RULES);
    expect(examples.find((e) => e.post.startsWith("A bakery's reel"))).toMatchObject({ category: "learn", subcategory: "recipe" });
    expect(examples.some((e) => e.post.includes("grocery"))).toBe(false);
  });

  it("falls back to the built-in rules if the file is missing", () => {
    const { rules, source } = loadCategoryRules("/nonexistent/category-rules.md");
    expect(rules).toEqual(DEFAULT_RULES);
    expect(source).toContain("missing");
  });

  it("only uses bullets under Rules and decided rows under Borderline examples", () => {
    const md = `# x\n- not a rule\n## Rules\n- rule one\ntext\n- rule two\n## Borderline examples\n| post | category | subcategory | why |\n| --- | --- | --- | --- |\n| a | place | food | y |\n| b | ? | ? | ask the lead |\n| c | food | cafe | bad category |\n## Other\n- nope`;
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
});
