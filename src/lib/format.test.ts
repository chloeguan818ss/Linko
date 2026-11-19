import { describe, expect, it } from "vitest";
import { cardHeadline, timeAgo } from "./format";

describe("timeAgo", () => {
  const now = new Date("2026-11-17T12:00:00Z");
  it.each([
    ["2026-11-17T11:59:30Z", "just now"],
    ["2026-11-17T11:35:00Z", "25 min ago"],
    ["2026-11-17T09:00:00Z", "3 h ago"],
    ["2026-11-15T12:00:00Z", "2 d ago"],
    ["2026-11-01T12:00:00Z", "Nov 1"],
  ])("%s -> %s", (iso, want) => {
    expect(timeAgo(iso, now)).toBe(want);
  });
});

describe("cardHeadline", () => {
  it("prefers summary, then title, then the host", () => {
    expect(cardHeadline({ summary: "S", title: "T", source_url: null })).toBe("S");
    expect(cardHeadline({ summary: null, title: "T", source_url: null })).toBe("T");
    expect(cardHeadline({ summary: null, title: null, source_url: "https://www.tiktok.com/@a/video/1", source_app: "tiktok" })).toBe("TikTok post");
    expect(cardHeadline({ summary: null, title: null, source_url: "https://www.example.com/a", source_app: "other" })).toBe("example.com");
  });
});
