import { WEEKEND_BASELINE, type Ratio, type ScopeMetrics, type WeekMetrics } from "./compute";

const HEADER = [
  "week_start", "week_end", "scope",
  "saves", "low_save_days",
  "weekend_opened", "weekend_saves_before", "weekend_retrieval", "weekend_baseline", "weekend_state",
  "confirmed_correct", "confirmed", "accuracy", "unconfirmed",
  "ready_count_for_speed", "speed_median_s", "speed_p90_s",
  "ended", "ready", "needs_input", "failed", "processing", "ready_share", "needs_input_share", "failed_share",
  "instagram_ready_share", "tiktok_ready_share", "other_ready_share",
  "top_errors",
  "place_saves", "place_google_match", "place_google_match_share", "place_confirmed", "place_confirmed_share",
];

const num = (n: number | null) => (n === null ? "" : String(Math.round(n * 10000) / 10000));
const share = (r: Ratio) => num(r.share);

function cell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function row(w: WeekMetrics, scope: string, m: ScopeMetrics): string[] {
  const srcShare = (app: string) => {
    const c = m.captureBySource[app];
    return c && c.ended ? num(c.ready / c.ended) : "";
  };
  return [
    w.weekStart, w.weekEnd, scope,
    String(m.saves), String(m.lowSaveDays.length),
    String(m.weekend.num), String(m.weekend.den), share(m.weekend), String(WEEKEND_BASELINE), m.weekend.state,
    String(m.accuracy.num), String(m.accuracy.den), share(m.accuracy), String(m.unconfirmed),
    String(m.speed.n), num(m.speed.median), num(m.speed.p90),
    String(m.capture.ended), String(m.capture.ready), String(m.capture.needs_input), String(m.capture.failed), String(m.capture.processing),
    num(m.capture.readyShare), num(m.capture.needsInputShare), num(m.capture.failedShare),
    srcShare("instagram"), srcShare("tiktok"), srcShare("other"),
    m.topErrors.map((e) => `${e.error} (${e.count})`).join("; "),
    String(m.places.total), String(m.places.matched.num), share(m.places.matched), String(m.places.confirmed.num), share(m.places.confirmed),
  ];
}

/** One row per week per scope (team first, then each member). Counts only. */
export function metricsCsv(weeks: WeekMetrics[]): string {
  const lines = [HEADER.join(",")];
  for (const w of weeks) {
    lines.push(row(w, "team", w.team).map(cell).join(","));
    for (const { member, metrics } of w.members) lines.push(row(w, member.name, metrics).map(cell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
