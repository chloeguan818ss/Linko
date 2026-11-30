/** Day choices for the plan form, in the member's timezone (America/Los_Angeles for now). */
const TZ = "America/Los_Angeles";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export type DayOption = { date: string; label: string };

function ymd(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function addDays(date: string, n: number): string {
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
