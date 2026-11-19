import { describe, expect, it } from "vitest";
import { effectiveStatus } from "./status";

describe("effectiveStatus", () => {
  const now = new Date("2026-11-17T12:00:00Z");
  it("keeps fresh processing rows as processing", () => {
    expect(effectiveStatus({ capture_status: "processing", updated_at: "2026-11-17T11:59:00Z" }, now)).toBe("processing");
  });
  it("shows rows stuck for more than 2 minutes as needs_input", () => {
    expect(effectiveStatus({ capture_status: "processing", updated_at: "2026-11-17T11:57:59Z" }, now)).toBe("needs_input");
  });
  it("leaves other statuses alone", () => {
    expect(effectiveStatus({ capture_status: "ready", updated_at: "2020-01-01T00:00:00Z" }, now)).toBe("ready");
  });
});
