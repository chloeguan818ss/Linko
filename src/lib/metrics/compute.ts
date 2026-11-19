/**
 * Linko success numbers, computed from counts only (definitions: docs/metrics.md).
 * Pure: give it members, saves and opens; no database, no post content.
 */
import { addDays, localDate, mondayOf, startOfDay, TEAM_TIMEZONE } from "./time";

export const WEEKEND_BASELINE = 0.42; // survey baseline for weekend retrieval
export const LOW_SAVES_PER_DAY = 3; // flag a member-day with fewer saves than this
export const FLAG_FROM = "2026-11-19"; // first day the low-saves flag applies

export type MetricsMember = { id: string; name: string; timezone: string | null };
export type MetricsSave = {
  id: string;
  user_id: string;
  saved_at: string;
  ready_at: string | null;
  source_app: string | null;
  status: string | null; // effective status: processing | ready | needs_input | failed
  error: string | null; // effective capture_error
  category: string | null;
  ai_category: string | null;
  category_confirmed: boolean | null;
  google_place_id: string | null;
  location_confirmed: boolean | null;
};
export type MetricsOpen = { saved_item_id: string; opened_at: string };

export type Ratio = { num: number; den: number; share: number | null };
export type CaptureCounts = { ready: number; needs_input: number; failed: number; processing: number; ended: number };
export type LowSaveDay = { memberId: string; date: string; count: number };

export type ScopeMetrics = {
  saves: number;
  weekend: Ratio & { state: "not_started" | "in_progress" | "done" };
  accuracy: Ratio; // num = confirmed and category = ai_category; den = confirmed with an ai_category
  unconfirmed: number; // has an ai_category, category_confirmed = false
  speed: { n: number; median: number | null; p90: number | null }; // seconds
  capture: CaptureCounts & { readyShare: number | null; needsInputShare: number | null; failedShare: number | null };
  captureBySource: Record<string, CaptureCounts>;
  topErrors: { error: string; count: number }[];
  places: { total: number; matched: Ratio; confirmed: Ratio };
  lowSaveDays: LowSaveDay[];
};

export type WeekMetrics = {
  weekStart: string; // Monday (America/Los_Angeles)
  weekEnd: string; // Sunday
  current: boolean;
  team: ScopeMetrics;
  members: { member: MetricsMember; metrics: ScopeMetrics }[];
};

const ratio = (num: number, den: number): Ratio => ({ num, den, share: den === 0 ? null : num / den });
const tzOf = (m: MetricsMember) => m.timezone || TEAM_TIMEZONE;

/** Linear interpolation between closest ranks (same as Postgres percentile_cont). */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const rank = p * (v.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return v[lo] + (v[hi] - v[lo]) * (rank - lo);
}

function weekendState(weekStart: string, tz: string, now: Date): ScopeMetrics["weekend"]["state"] {
  if (now < startOfDay(addDays(weekStart, 5), tz)) return "not_started";
  if (now < startOfDay(addDays(weekStart, 7), tz)) return "in_progress";
  return "done";
}

function emptyCapture(): CaptureCounts {
  return { ready: 0, needs_input: 0, failed: 0, processing: 0, ended: 0 };
}

function countCapture(saves: MetricsSave[]) {
  const all = emptyCapture();
  const bySource: Record<string, CaptureCounts> = {};
  for (const s of saves) {
    const src = (bySource[s.source_app ?? "other"] ??= emptyCapture());
    for (const c of [all, src]) {
      if (s.status === "ready" || s.status === "needs_input" || s.status === "failed") {
        c[s.status]++;
        c.ended++;
      } else c.processing++;
    }
  }
  return { all, bySource };
}

/** Metrics for one scope (a member, or the team) in one week. */
function scopeMetrics(args: {
  weekStart: string;
  weekSaves: MetricsSave[]; // saves made this week by the scope's members
  weekendRows: { num: number; den: number; state: ScopeMetrics["weekend"]["state"] }[];
  lowSaveDays: LowSaveDay[];
}): ScopeMetrics {
  const { weekSaves } = args;
  const withAi = weekSaves.filter((s) => s.ai_category);
  const confirmed = withAi.filter((s) => s.category_confirmed);
  const speeds = weekSaves
    .filter((s) => s.ready_at)
    .map((s) => (new Date(s.ready_at!).getTime() - new Date(s.saved_at).getTime()) / 1000)
    .filter((x) => x >= 0);
  const { all, bySource } = countCapture(weekSaves);
  const errors = new Map<string, number>();
  for (const s of weekSaves) {
    if ((s.status === "needs_input" || s.status === "failed") && s.error) errors.set(s.error, (errors.get(s.error) ?? 0) + 1);
  }
  const places = weekSaves.filter((s) => s.category === "place");
  const states = args.weekendRows.map((r) => r.state);
  const weekendNum = args.weekendRows.reduce((a, r) => a + r.num, 0);
  const weekendDen = args.weekendRows.reduce((a, r) => a + r.den, 0);

  return {
    saves: weekSaves.length,
    weekend: {
      ...ratio(weekendNum, weekendDen),
      state: states.includes("in_progress") ? "in_progress" : states.every((s) => s === "done") ? "done" : states.includes("done") ? "in_progress" : "not_started",
    },
    accuracy: ratio(confirmed.filter((s) => s.category === s.ai_category).length, confirmed.length),
    unconfirmed: withAi.length - confirmed.length,
    speed: { n: speeds.length, median: percentile(speeds, 0.5), p90: percentile(speeds, 0.9) },
    capture: {
      ...all,
      readyShare: all.ended ? all.ready / all.ended : null,
      needsInputShare: all.ended ? all.needs_input / all.ended : null,
      failedShare: all.ended ? all.failed / all.ended : null,
    },
    captureBySource: bySource,
    topErrors: [...errors.entries()]
      .map(([error, count]) => ({ error, count }))
      .sort((a, b) => b.count - a.count || a.error.localeCompare(b.error))
      .slice(0, 5),
    places: {
      total: places.length,
      matched: ratio(places.filter((s) => s.google_place_id).length, places.length),
      confirmed: ratio(places.filter((s) => s.location_confirmed).length, places.length),
    },
    lowSaveDays: args.lowSaveDays,
  };
}

/** Every week from the first save's week to the current week, newest first. */
export function computeMetrics(input: {
  members: MetricsMember[];
  saves: MetricsSave[];
  opens: MetricsOpen[];
  now: Date;
  flagFrom?: string;
}): WeekMetrics[] {
  const { members, saves, opens, now } = input;
  const flagFrom = input.flagFrom ?? FLAG_FROM;
  const weekOf = (s: MetricsSave) => mondayOf(localDate(s.saved_at, TEAM_TIMEZONE));
  const currentWeek = mondayOf(localDate(now, TEAM_TIMEZONE));
  const firstWeek = saves.reduce((min, s) => (weekOf(s) < min ? weekOf(s) : min), currentWeek);

  const savesByMember = new Map<string, MetricsSave[]>();
  for (const s of saves) savesByMember.set(s.user_id, [...(savesByMember.get(s.user_id) ?? []), s]);
  const opensBySave = new Map<string, string[]>();
  for (const o of opens) opensBySave.set(o.saved_item_id, [...(opensBySave.get(o.saved_item_id) ?? []), o.opened_at]);

  const weeks: WeekMetrics[] = [];
  for (let week = currentWeek; week >= firstWeek; week = addDays(week, -7)) {
    const weekEnd = addDays(week, 6);
    const memberRows = members.map((member) => {
      const tz = tzOf(member);
      const own = savesByMember.get(member.id) ?? [];

      // Weekend retrieval: saves made before the weekend ended (member's timezone),
      // and of those, the ones opened on that Saturday or Sunday (member's timezone).
      const weekendDays = new Set([addDays(week, 5), addDays(week, 6)]);
      const weekendEnds = startOfDay(addDays(week, 7), tz);
      const before = own.filter((s) => new Date(s.saved_at) < weekendEnds);
      const opened = before.filter((s) => (opensBySave.get(s.id) ?? []).some((at) => weekendDays.has(localDate(at, tz))));
      const weekendRow = { num: opened.length, den: before.length, state: weekendState(week, tz, now) };

      // Low-save days: completed days from flagFrom on, in this week, member's timezone.
      const today = localDate(now, tz);
      const lowSaveDays: LowSaveDay[] = [];
      for (let d = week; d <= weekEnd; d = addDays(d, 1)) {
        if (d < flagFrom || d >= today) continue;
        const count = own.filter((s) => localDate(s.saved_at, tz) === d).length;
        if (count < LOW_SAVES_PER_DAY) lowSaveDays.push({ memberId: member.id, date: d, count });
      }

      const weekSaves = own.filter((s) => weekOf(s) === week);
      return { member, weekendRow, weekSaves, lowSaveDays };
    });

    weeks.push({
      weekStart: week,
      weekEnd,
      current: week === currentWeek,
      team: scopeMetrics({
        weekStart: week,
        weekSaves: memberRows.flatMap((r) => r.weekSaves),
        weekendRows: memberRows.map((r) => r.weekendRow),
        lowSaveDays: memberRows.flatMap((r) => r.lowSaveDays),
      }),
      members: memberRows.map((r) => ({
        member: r.member,
        metrics: scopeMetrics({ weekStart: week, weekSaves: r.weekSaves, weekendRows: [r.weekendRow], lowSaveDays: r.lowSaveDays }),
      })),
    });
  }
  return weeks;
}
