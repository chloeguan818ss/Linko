import Link from "next/link";
import { notFound } from "next/navigation";
import { getAdmin } from "@/lib/admin";
import { computeMetrics, LOW_SAVES_PER_DAY, WEEKEND_BASELINE, type Ratio, type ScopeMetrics } from "@/lib/metrics/compute";
import { loadMetricsData } from "@/lib/metrics/load";
import { resolveBugReport } from "./actions";

export const metadata = { title: "Metrics · Linko", robots: { index: false } };

const pct = (r: Ratio) => (r.share === null ? "–" : `${Math.round(r.share * 100)}% (${r.num}/${r.den})`);
const pctOf = (share: number | null) => (share === null ? "–" : `${Math.round(share * 100)}%`);
const secs = (n: number | null) => (n === null ? "–" : n < 90 ? `${Math.round(n)} s` : `${(n / 60).toFixed(1)} min`);
const shortDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function weekend(m: ScopeMetrics) {
  if (m.weekend.state === "not_started") return "weekend not reached";
  const value = pct(m.weekend);
  const vs = m.weekend.share === null ? "" : m.weekend.share >= WEEKEND_BASELINE ? " ▲" : " ▼";
  return `${value}${vs}${m.weekend.state === "in_progress" ? " (so far)" : ""}`;
}

const th = "px-3 py-2 text-left font-semibold text-neutral-600 whitespace-nowrap";
const td = "px-3 py-2 whitespace-nowrap tabular-nums";

export default async function MetricsPage({ searchParams }: PageProps<"/admin/metrics">) {
  if (!(await getAdmin())) notFound();
  const { members, saves, opens, bugReports } = await loadMetricsData();
  const weeks = computeMetrics({ members, saves, opens, now: new Date() });
  const { week: wanted } = await searchParams;
  const selected = weeks.find((w) => w.weekStart === wanted) ?? weeks[0];
  const nameOf = new Map(members.map((m) => [m.id, m.name]));

  const scopeRows = [{ name: "Team", m: selected.team }, ...selected.members.map((x) => ({ name: x.member.name, m: x.metrics }))];

  return (
    <main className="mx-auto max-w-6xl px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Linko metrics</h1>
          <p className="text-sm text-neutral-600">
            Counts only. Weeks run Monday to Sunday, America/Los_Angeles. Definitions: docs/metrics.md.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/" className="flex min-h-11 items-center rounded-xl border border-neutral-300 px-4 font-medium">
            Back to Linko
          </Link>
          <a href="/admin/metrics/csv" className="flex min-h-11 items-center rounded-xl bg-accent px-4 font-medium text-white">
            Download CSV
          </a>
        </div>
      </header>

      <section aria-labelledby="by-week" className="mt-6">
        <h2 id="by-week" className="text-lg font-semibold">Team by week</h2>
        <div className="mt-2 overflow-x-auto rounded-xl border border-neutral-200">
          <table className="min-w-full text-sm">
            <thead className="bg-neutral-50">
              <tr>
                <th className={th}>Week</th>
                <th className={th}>Saves</th>
                <th className={th}>Weekend retrieval (baseline {WEEKEND_BASELINE * 100}%)</th>
                <th className={th}>AI accuracy (confirmed)</th>
                <th className={th}>Unconfirmed</th>
                <th className={th}>Speed median / p90</th>
                <th className={th}>Ready</th>
                <th className={th}>Places matched / confirmed</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.weekStart} className={`border-t border-neutral-200 ${w.weekStart === selected.weekStart ? "bg-accent-soft" : ""}`}>
                  <td className={td}>
                    <Link href={`/admin/metrics?week=${w.weekStart}`} className="font-medium text-accent underline underline-offset-2">
                      {shortDate(w.weekStart)} – {shortDate(w.weekEnd)}
                    </Link>
                    {w.current ? <span className="ml-1 text-neutral-500">(this week)</span> : null}
                  </td>
                  <td className={td}>{w.team.saves}</td>
                  <td className={td}>{weekend(w.team)}</td>
                  <td className={td}>{pct(w.team.accuracy)}</td>
                  <td className={td}>{w.team.unconfirmed}</td>
                  <td className={td}>
                    {secs(w.team.speed.median)} / {secs(w.team.speed.p90)}
                  </td>
                  <td className={td}>{pctOf(w.team.capture.readyShare)}</td>
                  <td className={td}>
                    {pct(w.team.places.matched)} / {pct(w.team.places.confirmed)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="week-detail" className="mt-8">
        <h2 id="week-detail" className="text-lg font-semibold">
          Week of {shortDate(selected.weekStart)} – {shortDate(selected.weekEnd)}
          {selected.current ? " (this week)" : ""}
        </h2>
        <div className="mt-2 overflow-x-auto rounded-xl border border-neutral-200">
          <table className="min-w-full text-sm">
            <thead className="bg-neutral-50">
              <tr>
                <th className={th}>Member</th>
                <th className={th}>Saves</th>
                <th className={th}>Days under {LOW_SAVES_PER_DAY}</th>
                <th className={th}>Weekend retrieval</th>
                <th className={th}>AI accuracy</th>
                <th className={th}>Unconfirmed</th>
                <th className={th}>Median</th>
                <th className={th}>p90</th>
                <th className={th}>Ready / needs input / failed</th>
                <th className={th}>Processing</th>
                <th className={th}>Google match</th>
                <th className={th}>Location confirmed</th>
              </tr>
            </thead>
            <tbody>
              {scopeRows.map(({ name, m }) => (
                <tr key={name} className={`border-t border-neutral-200 ${name === "Team" ? "font-semibold" : ""}`}>
                  <td className={td}>{name}</td>
                  <td className={td}>{m.saves}</td>
                  <td className={`${td} ${m.lowSaveDays.length ? "text-red-700" : ""}`}>{m.lowSaveDays.length || "–"}</td>
                  <td className={td}>{weekend(m)}</td>
                  <td className={td}>{pct(m.accuracy)}</td>
                  <td className={td}>{m.unconfirmed}</td>
                  <td className={td}>{secs(m.speed.median)}</td>
                  <td className={td}>{secs(m.speed.p90)}</td>
                  <td className={td}>
                    {pctOf(m.capture.readyShare)} / {pctOf(m.capture.needsInputShare)} / {pctOf(m.capture.failedShare)}
                  </td>
                  <td className={td}>{m.capture.processing}</td>
                  <td className={td}>{pct(m.places.matched)}</td>
                  <td className={td}>{pct(m.places.confirmed)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-3">
          <div>
            <h3 className="font-semibold">Members under {LOW_SAVES_PER_DAY} saves a day</h3>
            <p className="text-xs text-neutral-500">From Nov 19, completed days, member&apos;s timezone.</p>
            {selected.team.lowSaveDays.length === 0 ? (
              <p className="mt-2 text-sm text-neutral-600">None this week.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {selected.team.lowSaveDays.map((d) => (
                  <li key={`${d.memberId}-${d.date}`}>
                    <span className="font-medium">{nameOf.get(d.memberId)}</span> · {shortDate(d.date)}: {d.count} {d.count === 1 ? "save" : "saves"}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="font-semibold">Capture health by source</h3>
            {Object.keys(selected.team.captureBySource).length === 0 ? (
              <p className="mt-2 text-sm text-neutral-600">No saves this week.</p>
            ) : (
              <table className="mt-2 text-sm">
                <thead>
                  <tr>
                    <th className="pr-3 text-left font-semibold text-neutral-600">Source</th>
                    <th className="pr-3 text-left font-semibold text-neutral-600">Ready</th>
                    <th className="pr-3 text-left font-semibold text-neutral-600">Needs input</th>
                    <th className="text-left font-semibold text-neutral-600">Failed</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(selected.team.captureBySource).map(([app, c]) => (
                    <tr key={app}>
                      <td className="pr-3">{app}</td>
                      <td className="pr-3 tabular-nums">{c.ended ? pctOf(c.ready / c.ended) : "–"}</td>
                      <td className="pr-3 tabular-nums">{c.ended ? pctOf(c.needs_input / c.ended) : "–"}</td>
                      <td className="tabular-nums">{c.ended ? pctOf(c.failed / c.ended) : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div>
            <h3 className="font-semibold">Most common capture errors</h3>
            {selected.team.topErrors.length === 0 ? (
              <p className="mt-2 text-sm text-neutral-600">None this week.</p>
            ) : (
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
                {selected.team.topErrors.map((e) => (
                  <li key={e.error}>
                    <span className="break-all">{e.error}</span> ({e.count})
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="bugs" className="mt-8">
        <h2 id="bugs" className="text-lg font-semibold">Open bug reports ({bugReports.length})</h2>
        {bugReports.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-600">No open reports.</p>
        ) : (
          <div className="mt-2 overflow-x-auto rounded-xl border border-neutral-200">
            <table className="min-w-full text-sm">
              <thead className="bg-neutral-50">
                <tr>
                  <th className={th}>Date</th>
                  <th className={th}>Reporter</th>
                  <th className={th}>Page</th>
                  <th className={th}>Message</th>
                  <th className={th}>
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {bugReports.map((b) => (
                  <tr key={b.id} className="border-t border-neutral-200 align-top">
                    <td className={td}>
                      {b.created_at ? new Date(b.created_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" }) : "–"}
                    </td>
                    <td className={td}>{b.reporter}</td>
                    <td className={td}>{b.page ?? "–"}</td>
                    <td className="max-w-md px-3 py-2">{b.message}</td>
                    <td className="px-3 py-2">
                      <form action={resolveBugReport}>
                        <input type="hidden" name="id" value={b.id} />
                        <button type="submit" className="min-h-11 rounded-xl border border-neutral-300 px-3 font-medium">
                          Resolved
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="mt-8 text-xs text-neutral-500">
        Time-to-plan is measured with a stopwatch during the Thanksgiving test, not by the app. Unconfirmed saves say nothing about AI accuracy.
      </p>
    </main>
  );
}
