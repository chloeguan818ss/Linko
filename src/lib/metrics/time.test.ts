import { describe, expect, it } from "vitest";
import { addDays, localDate, mondayOf, startOfDay } from "./time";

describe("metrics time helpers", () => {
  it("localDate uses the timezone, not UTC", () => {
    expect(localDate("2026-11-16T07:30:00Z", "America/Los_Angeles")).toBe("2026-11-15");
    expect(localDate("2026-11-16T07:30:00Z", "America/New_York")).toBe("2026-11-16");
  });

  it("weeks start on Monday", () => {
    expect(mondayOf("2026-11-16")).toBe("2026-11-16");
    expect(mondayOf("2026-11-22")).toBe("2026-11-16");
    expect(mondayOf("2026-11-23")).toBe("2026-11-23");
    expect(addDays("2026-11-30", 2)).toBe("2026-12-02");
  });

  it("startOfDay is local midnight, across a DST change", () => {
    expect(startOfDay("2026-11-16", "America/Los_Angeles").toISOString()).toBe("2026-11-16T08:00:00.000Z");
    expect(startOfDay("2026-11-16", "America/New_York").toISOString()).toBe("2026-11-16T05:00:00.000Z");
    expect(startOfDay("2026-10-31", "America/Los_Angeles").toISOString()).toBe("2026-10-31T07:00:00.000Z"); // PDT
    expect(startOfDay("2026-11-01", "America/Los_Angeles").toISOString()).toBe("2026-11-01T07:00:00.000Z"); // DST ends at 2am
    expect(startOfDay("2026-11-02", "America/Los_Angeles").toISOString()).toBe("2026-11-02T08:00:00.000Z"); // PST
  });
});
