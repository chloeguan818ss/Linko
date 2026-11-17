import { describe, expect, it } from "vitest";
import { buildReport, parseCsv, type Outcome } from "./report";

describe("parseCsv", () => {
  it("handles quotes, commas inside quotes, CRLF and blank lines", () => {
    expect(parseCsv('url,category,subcategory\r\n"https://x.com/a?b=1,2",place,food\n\nhttps://y,learn,"re""cipe"\n')).toEqual([
      ["url", "category", "subcategory"],
      ["https://x.com/a?b=1,2", "place", "food"],
      ["https://y", "learn", 're"cipe'],
    ]);
  });
});

describe("buildReport", () => {
  const o = (url: string, app: string, want: [string, string], got: [string, string] | null, hadCaption = true): Outcome => ({
    row: { url, category: want[0], subcategory: want[1] },
    app,
    hadCaption,
    status: got ? "classified" : "not_read",
    category: got?.[0],
    subcategory: got?.[1],
    summary: got ? "a summary" : undefined,
    detail: got ? undefined : "no preview data",
    confidence: got ? 0.8 : undefined,
  });
  const outcomes = [
    o("u1", "instagram", ["place", "food"], ["place", "food"]),
    o("u2", "instagram", ["learn", "recipe"], ["place", "food"]),
    o("u3", "tiktok", ["other", "inspiration"], ["other", "tip"], false),
    o("u4", "tiktok", ["learn", "tip"], null, false),
  ];
  outcomes[0].place_name = "Kato";
  outcomes[0].place_match = true;
  const md = buildReport(outcomes, "test-model", "docs/category-rules.md");

  it("reports accuracy over all rows and over classified rows", () => {
    expect(md).toContain("| category | 50.0% (2/4) | 66.7% (2/3) |");
    expect(md).toContain("| category + subcategory | 25.0% (1/4) | 33.3% (1/3) |");
  });

  it("splits by source app and counts rows without caption", () => {
    expect(md).toContain("| instagram | 2 | 50.0% (1/2) | 50.0% (1/2) | 0 |");
    expect(md).toContain("| tiktok | 2 | 50.0% (1/2) | 0.0% (0/2) | 2 |");
    expect(md).toContain("Rows with no caption: 2");
  });

  it("reports place_name and Google match counts for rows labeled place", () => {
    expect(md).toContain("- Rows labeled place: 1");
    expect(md).toContain("- Got a place_name from the AI: 100.0% (1/1)");
    expect(md).toContain("- Of those, got a Google match: 100.0% (1/1)");
    const unchecked = buildReport(
      [{ ...outcomes[0], place_match: null }, { ...outcomes[0], row: { ...outcomes[0].row, url: "u5" }, place_name: null, place_match: null }],
      "m",
      "x",
    );
    expect(unchecked).toContain("- Got a place_name from the AI: 50.0% (1/2)");
    expect(unchecked).toContain("not checked: Places not configured or daily cap reached");
  });

  it("has a confusion table and lists the misses", () => {
    expect(md).toContain("| learn | 1 | 0 | 0 | 1 |");
    expect(md).toContain("## Misses (3)");
    expect(md).toContain("| u2 | learn / recipe | place / food | 0.8 | a summary |");
    expect(md).toContain("| u4 | learn / tip | (not_read) |  | no preview data |");
  });
});
