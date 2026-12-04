/** Day choices for the plan form, in the member's timezone (America/Los_Angeles for now). */
const TZ = "America/Los_Angeles";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export type DayOption = { date: string; label: string };

export function ymd(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const dow = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** Today, tomorrow, and the coming Saturday and Sunday (no repeats). */
export function dayOptions(now: Date = new Date()): DayOption[] {
  const today = ymd(now);
  const opts: DayOption[] = [
    { date: today, label: `Today (${WEEKDAYS[dow(today)]})` },
    { date: addDays(today, 1), label: `Tomorrow (${WEEKDAYS[dow(addDays(today, 1))]})` },
  ];
  for (const target of [6, 0]) {
    const date = addDays(today, (target - dow(today) + 7) % 7);
    if (!opts.some((o) => o.date === date)) {
      const [, m, d] = date.split("-").map(Number);
      opts.push({ date, label: `${target === 6 ? "Saturday" : "Sunday"} ${m}/${d}` });
    }
  }
  return opts;
}

/** The calendar ("Other day") lets a member plan up to this many days ahead (team decision 2026-12-03). */
export const MAX_DAYS_AHEAD = 60;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Wed 12/16" for a YYYY-MM-DD date. */
export function shortLabel(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${WEEKDAYS[dow(date)]} ${m}/${d}`;
}

/** The first and last day the calendar allows: today and today + MAX_DAYS_AHEAD, in Los Angeles time. */
export function plannableRange(now: Date = new Date()): { first: string; last: string } {
  const first = ymd(now);
  return { first, last: addDays(first, MAX_DAYS_AHEAD) };
}

/** "December 2026" for a month given as YYYY-MM. */
export function monthTitle(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** Moves a YYYY-MM month by n months. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/** The cells of a month grid starting on Sunday: null for the blanks before day 1, then each date. */
export function monthCells(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: dow(first) }, () => null);
  for (let d = 1; d <= daysIn; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  return cells;
}

export const isWeekend = (date: string) => dow(date) === 0 || dow(date) === 6;
