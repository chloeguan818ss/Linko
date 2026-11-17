import { describe, expect, it } from "vitest";
import { computeMetrics, percentile, type MetricsOpen, type MetricsSave } from "./compute";

/*
 * Fixture: two members, two full weeks (LA weeks Mon 2026-11-09 and Mon 2026-11-16),
 * computed on Monday 2026-11-23 10:00 in Los Angeles (so the current week, 11-23, is empty).
 * Amy is in America/Los_Angeles, Ben in America/New_York.
 * Every expected number below was worked out by hand from this table.
 */
const NOW = new Date("2026-11-23T18:00:00Z");
const members = [
  { id: "amy", name: "Amy", timezone: "America/Los_Angeles" },
  { id: "ben", name: "Ben", timezone: "America/New_York" },
];

const save = (id: string, user_id: string, saved_at: string, over: Partial<MetricsSave>): MetricsSave => ({
  id, user_id, saved_at, ready_at: null, source_app: "instagram", status: "ready", error: null,
  category: null, ai_category: null, category_confirmed: false, google_place_id: null, location_confirmed: false, ...over,
});
const plus = (iso: string, s: number) => new Date(new Date(iso).getTime() + s * 1000).toISOString();

const saves: MetricsSave[] = [
  // Amy, week 11-09
  save("a1", "amy", "2026-11-10T17:00:00Z", { ready_at: plus("2026-11-10T17:00:00Z", 30), category: "place", ai_category: "place", category_confirmed: true, google_place_id: "g1", location_confirmed: true }),
  save("a2", "amy", "2026-11-12T20:00:00Z", { ready_at: plus("2026-11-12T20:00:00Z", 60), source_app: "tiktok", category: "learn", ai_category: "learn" }),
  // a3: the AI said place, Amy corrected it to learn -> lowers accuracy
  save("a3", "amy", "2026-11-14T19:00:00Z", { ready_at: plus("2026-11-14T19:00:00Z", 90), category: "learn", ai_category: "place", category_confirmed: true }),
  // Amy, week 11-16
  save("a4", "amy", "2026-11-19T18:00:00Z", { source_app: "tiktok", status: "needs_input", error: "no preview data" }),
  save("a5", "amy", "2026-11-20T18:00:00Z", { ready_at: plus("2026-11-20T18:00:00Z", 20), category: "place", ai_category: "place" }),
  save("a6", "amy", "2026-11-20T19:00:00Z", { ready_at: plus("2026-11-20T19:00:00Z", 40), category: "place", ai_category: "place", category_confirmed: true, google_place_id: "g6" }),
  save("a7", "amy", "2026-11-20T20:00:00Z", { status: "failed", error: "classify: invalid AI output after retry" }),
  // Ben, week 11-09
  save("b1", "ben", "2026-11-09T15:00:00Z", { ready_at: plus("2026-11-09T15:00:00Z", 100), category: "other", ai_category: "other", category_confirmed: true }),
  // b2: Sunday 11-15 20:30 in LA (week 11-09), 23:30 in New York
  save("b2", "ben", "2026-11-16T04:30:00Z", { ready_at: plus("2026-11-16T04:30:00Z", 200), source_app: "tiktok", category: "place", ai_category: "place", google_place_id: "g2", location_confirmed: true }),
  // Ben, week 11-16
  save("b3", "ben", "2026-11-19T15:00:00Z", { ready_at: plus("2026-11-19T15:00:00Z", 10), source_app: "tiktok", category: "learn", ai_category: "learn", category_confirmed: true }),
  save("b4", "ben", "2026-11-19T16:00:00Z", { source_app: "tiktok", status: "needs_input", error: "no preview data" }),
  save("b5", "ben", "2026-11-19T17:00:00Z", { source_app: "other", status: "needs_input", error: "unsupported source" }),
  // b6: Friday 11-20 23:30 in New York; still processing
  save("b6", "ben", "2026-11-21T04:30:00Z", { status: "processing" }),
];

const opens: MetricsOpen[] = [
  { saved_item_id: "a1", opened_at: "2026-11-14T20:00:00Z" }, // Sat 11-14 LA -> counts, week 11-09
  { saved_item_id: "a2", opened_at: "2026-11-11T20:00:00Z" }, // Wed: weekday only, must NOT count
  { saved_item_id: "a3", opened_at: "2026-11-16T07:30:00Z" }, // Sun 11-15 23:30 LA (Monday in UTC) -> counts
  { saved_item_id: "a1", opened_at: "2026-11-21T18:00:00Z" }, // Sat 11-21 -> counts, week 11-16
  { saved_item_id: "a5", opened_at: "2026-11-22T17:00:00Z" }, // Sun 11-22 -> counts, week 11-16
  { saved_item_id: "b1", opened_at: "2026-11-15T04:30:00Z" }, // Sat 11-14 23:30 New York (Friday in LA) -> counts for Ben
  { saved_item_id: "b2", opened_at: "2026-11-16T05:30:00Z" }, // Mon 11-16 00:30 New York (Sunday in LA) -> does NOT count for Ben
  { saved_item_id: "b3", opened_at: "2026-11-22T15:00:00Z" }, // Sun 11-22 New York -> counts, week 11-16
];

const weeks = computeMetrics({ members, saves, opens, now: NOW, flagFrom: "2026-11-19" });
const week = (start: string) => weeks.find((w) => w.weekStart === start)!;
const member = (start: string, id: string) => week(start).members.find((m) => m.member.id === id)!.metrics;

describe("computeMetrics on the hand-computed fixture", () => {
  it("lists the current week and every earlier week, newest first", () => {
    expect(weeks.map((w) => [w.weekStart, w.weekEnd, w.current])).toEqual([
      ["2026-11-23", "2026-11-29", true],
      ["2026-11-16", "2026-11-22", false],
      ["2026-11-09", "2026-11-15", false],
    ]);
  });

  it("1. saves per week (LA weeks), per member and team", () => {
    expect([member("2026-11-09", "amy").saves, member("2026-11-09", "ben").saves, week("2026-11-09").team.saves]).toEqual([3, 2, 5]);
    expect([member("2026-11-16", "amy").saves, member("2026-11-16", "ben").saves, week("2026-11-16").team.saves]).toEqual([4, 4, 8]);
    expect(week("2026-11-23").team.saves).toBe(0);
  });

  it("1. flags member-days from Nov 19 with fewer than 3 saves (member's timezone, completed days only)", () => {
    // Amy (LA): 11-19 = 1, 11-20 = 3 (not flagged), 11-21 = 0, 11-22 = 0.
    expect(member("2026-11-16", "amy").lowSaveDays).toEqual([
      { memberId: "amy", date: "2026-11-19", count: 1 },
      { memberId: "amy", date: "2026-11-21", count: 0 },
      { memberId: "amy", date: "2026-11-22", count: 0 },
    ]);
    // Ben (New York): 11-19 = 3 (not flagged), 11-20 = 1 (b6 at 23:30), 11-21 = 0, 11-22 = 0.
    expect(member("2026-11-16", "ben").lowSaveDays).toEqual([
      { memberId: "ben", date: "2026-11-20", count: 1 },
      { memberId: "ben", date: "2026-11-21", count: 0 },
      { memberId: "ben", date: "2026-11-22", count: 0 },
    ]);
    expect(week("2026-11-16").team.lowSaveDays).toHaveLength(6);
    expect(week("2026-11-09").team.lowSaveDays).toEqual([]); // before Nov 19
    expect(week("2026-11-23").team.lowSaveDays).toEqual([]); // today (11-23) is not complete yet
  });

  it("2. weekend retrieval: saves before the weekend ended, opened on that Sat/Sun in the member's timezone", () => {
    // Week 11-09. Amy: a1, a2, a3 saved before Mon 11-16 00:00 LA; a1 (Sat) and a3 (Sun 23:30 LA) opened; a2 weekday only.
    expect(member("2026-11-09", "amy").weekend).toMatchObject({ num: 2, den: 3, share: 2 / 3, state: "done" });
    // Ben: b1, b2 saved before Mon 11-16 00:00 New York; b1 opened Sat 23:30 NY; b2 opened Monday 00:30 NY.
    expect(member("2026-11-09", "ben").weekend).toMatchObject({ num: 1, den: 2, share: 0.5 });
    expect(week("2026-11-09").team.weekend).toMatchObject({ num: 3, den: 5, share: 0.6, state: "done" });
    // Week 11-16. Amy: 7 saves before the weekend ended, a1 and a5 opened that weekend. Ben: 6 saves, b3 opened.
    expect(member("2026-11-16", "amy").weekend).toMatchObject({ num: 2, den: 7 });
    expect(member("2026-11-16", "ben").weekend).toMatchObject({ num: 1, den: 6 });
    expect(week("2026-11-16").team.weekend).toMatchObject({ num: 3, den: 13, share: 3 / 13 });
    // Current week: weekend not reached yet.
    expect(week("2026-11-23").team.weekend.state).toBe("not_started");
  });

  it("3. accuracy among confirmed saves, and how many are unconfirmed", () => {
    // Week 11-09. Amy: confirmed a1 (right) and a3 (corrected) -> 1/2; a2 unconfirmed.
    expect(member("2026-11-09", "amy").accuracy).toEqual({ num: 1, den: 2, share: 0.5 });
    expect(member("2026-11-09", "amy").unconfirmed).toBe(1);
    // Ben: b1 confirmed right -> 1/1; b2 unconfirmed.
    expect(member("2026-11-09", "ben").accuracy).toEqual({ num: 1, den: 1, share: 1 });
    expect(week("2026-11-09").team.accuracy).toEqual({ num: 2, den: 3, share: 2 / 3 });
    expect(week("2026-11-09").team.unconfirmed).toBe(2);
    // Week 11-16: a6 and b3 confirmed right; a5 unconfirmed; a4, a7 have no AI answer and count in neither.
    expect(week("2026-11-16").team.accuracy).toEqual({ num: 2, den: 2, share: 1 });
    expect(week("2026-11-16").team.unconfirmed).toBe(1);
  });

  it("4. speed: median and p90 seconds from saved_at to ready_at", () => {
    // Amy week 11-09: 30, 60, 90 -> median 60, p90 = 60 + 0.8 * 30 = 84.
    expect(member("2026-11-09", "amy").speed).toEqual({ n: 3, median: 60, p90: 84 });
    // Ben week 11-09: 100, 200 -> median 150, p90 = 100 + 0.9 * 100 = 190.
    expect(member("2026-11-09", "ben").speed).toEqual({ n: 2, median: 150, p90: 190 });
    // Team week 11-09: 30, 60, 90, 100, 200 -> median 90, p90 = 100 + 0.6 * 100 = 160.
    expect(week("2026-11-09").team.speed).toEqual({ n: 5, median: 90, p90: 160 });
    // Team week 11-16: 10, 20, 40 -> median 20, p90 = 20 + 0.8 * 20 = 36.
    expect(week("2026-11-16").team.speed).toEqual({ n: 3, median: 20, p90: 36 });
    expect(week("2026-11-23").team.speed).toEqual({ n: 0, median: null, p90: null });
  });

  it("5. capture health: shares of ended saves, by source app, top errors", () => {
    expect(week("2026-11-09").team.capture).toMatchObject({ ready: 5, ended: 5, readyShare: 1, needsInputShare: 0, failedShare: 0 });
    // Week 11-16: ended 7 (b6 still processing): ready a5, a6, b3; needs input a4, b4, b5; failed a7.
    expect(week("2026-11-16").team.capture).toEqual({
      ready: 3, needs_input: 3, failed: 1, processing: 1, ended: 7,
      readyShare: 3 / 7, needsInputShare: 3 / 7, failedShare: 1 / 7,
    });
    expect(week("2026-11-16").team.captureBySource).toEqual({
      instagram: { ready: 2, needs_input: 0, failed: 1, processing: 1, ended: 3 },
      tiktok: { ready: 1, needs_input: 2, failed: 0, processing: 0, ended: 3 },
      other: { ready: 0, needs_input: 1, failed: 0, processing: 0, ended: 1 },
    });
    expect(member("2026-11-16", "ben").capture).toMatchObject({ readyShare: 1 / 3, needsInputShare: 2 / 3, failedShare: 0, processing: 1 });
    expect(week("2026-11-16").team.topErrors).toEqual([
      { error: "no preview data", count: 2 },
      { error: "classify: invalid AI output after retry", count: 1 },
      { error: "unsupported source", count: 1 },
    ]);
  });

  it("6. place matching: share with a Google match and share confirmed", () => {
    expect(week("2026-11-09").team.places).toEqual({ total: 2, matched: { num: 2, den: 2, share: 1 }, confirmed: { num: 2, den: 2, share: 1 } });
    // Week 11-16: a5 (no match), a6 (match, not confirmed); a3 is learn now and is not a place.
    expect(week("2026-11-16").team.places).toEqual({ total: 2, matched: { num: 1, den: 2, share: 0.5 }, confirmed: { num: 0, den: 2, share: 0 } });
    expect(member("2026-11-16", "ben").places.matched.share).toBeNull();
  });
});

describe("percentile", () => {
  it("interpolates between ranks", () => {
    expect(percentile([10, 20, 30, 40], 0.5)).toBe(25);
    expect(percentile([5], 0.9)).toBe(5);
    expect(percentile([], 0.5)).toBeNull();
  });
});
