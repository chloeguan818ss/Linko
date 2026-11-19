import { getAdmin } from "@/lib/admin";
import { computeMetrics } from "@/lib/metrics/compute";
import { metricsCsv } from "@/lib/metrics/csv";
import { loadMetricsData } from "@/lib/metrics/load";
import { localDate, TEAM_TIMEZONE } from "@/lib/metrics/time";

/** GET /admin/metrics/csv — the numbers on /admin/metrics as CSV. Admins only; 404 for everyone else. */
export async function GET() {
  if (!(await getAdmin())) return new Response("Not found", { status: 404 });
  const { members, saves, opens } = await loadMetricsData();
  const now = new Date();
  const csv = metricsCsv(computeMetrics({ members, saves, opens, now }));
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="linko-metrics-${localDate(now, TEAM_TIMEZONE)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
