import { describe, expect, it } from "vitest";
import { computeMetrics } from "./compute";
import { metricsCsv } from "./csv";

describe("metricsCsv", () => {
  const weeks = computeMetrics({
    members: [{ id: "m1", name: 'Amy "A", Jr', timezone: "America/Los_Angeles" }],
    saves: [
      {
        id: "s1", user_id: "m1", saved_at: "2026-11-17T18:00:00Z", ready_at: "2026-11-17T18:00:30Z", source_app: "instagram",
        status: "ready", error: null, category: "place", ai_category: "place", category_confirmed: true, google_place_id: "g", location_confirmed: false,
      },
    ],
    opens: [],
    now: new Date("2026-11-18T18:00:00Z"),
  });
  const csv = metricsCsv(weeks);
  const [header, team, member] = csv.trim().split("\r\n");

  it("has a header and one row per week per scope, team first", () => {
    expect(header.startsWith("week_start,week_end,scope,saves,")).toBe(true);
    expect(team.startsWith("2026-11-16,2026-11-22,team,1,")).toBe(true);
    expect(csv.trim().split("\r\n")).toHaveLength(3);
  });

  it("quotes names with commas and quotes", () => {
    expect(member.startsWith('2026-11-16,2026-11-22,"Amy ""A"", Jr",1,')).toBe(true);
  });

  it("writes shares as decimals and empty cells for no data", () => {
    const cols = header.split(",");
    const values = team.split(",");
    const at = (name: string) => values[cols.indexOf(name)];
    expect(at("accuracy")).toBe("1");
    expect(at("speed_median_s")).toBe("30");
    expect(at("weekend_baseline")).toBe("0.42");
    expect(at("place_confirmed_share")).toBe("0");
    expect(at("tiktok_ready_share")).toBe("");
  });
});
