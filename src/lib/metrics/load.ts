import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { MetricsMember, MetricsOpen, MetricsSave } from "./compute";

// Columns read for metrics: ids, times, statuses and categories. Never titles,
// captions, links, images, notes or place names.
const SAVE_COLUMNS =
  "id, user_id, saved_at, ready_at, source_app, effective_status, effective_error, category, ai_category, category_confirmed, google_place_id, location_confirmed";

const PAGE = 1000;

async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(`metrics read failed: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

export type OpenBugReport = { id: string; reporter: string; page: string | null; message: string; created_at: string | null };

/** Everything /admin/metrics needs, read with the service role (all members). */
export async function loadMetricsData() {
  const db = createAdminClient();
  const [profiles, saves, opens, bugs] = await Promise.all([
    readAll((f, t) => db.from("profiles").select("id, display_name, timezone").order("created_at").range(f, t)),
    readAll((f, t) => db.from("saved_items_view").select(SAVE_COLUMNS).order("saved_at").range(f, t)),
    readAll((f, t) => db.from("item_opens").select("saved_item_id, opened_at").order("opened_at").range(f, t)),
    readAll((f, t) =>
      db.from("bug_reports").select("id, user_id, page, message, created_at").is("resolved_at", null).order("created_at", { ascending: false }).range(f, t),
    ),
  ]);

  const members: MetricsMember[] = profiles.map((p) => ({
    id: p.id,
    name: p.display_name?.trim() || `Member ${p.id.slice(0, 4)}`,
    timezone: p.timezone,
  }));
  const nameOf = new Map(members.map((m) => [m.id, m.name]));

  return {
    members,
    saves: saves.map(
      (s): MetricsSave => ({
        id: s.id!,
        user_id: s.user_id!,
        saved_at: s.saved_at!,
        ready_at: s.ready_at,
        source_app: s.source_app,
        status: s.effective_status,
        error: s.effective_error,
        category: s.category,
        ai_category: s.ai_category,
        category_confirmed: s.category_confirmed,
        google_place_id: s.google_place_id,
        location_confirmed: s.location_confirmed,
      }),
    ),
    opens: opens.filter((o): o is MetricsOpen => Boolean(o.saved_item_id && o.opened_at)) as MetricsOpen[],
    bugReports: bugs.map(
      (b): OpenBugReport => ({
        id: b.id,
        reporter: b.user_id ? (nameOf.get(b.user_id) ?? "Former member") : "Former member",
        page: b.page,
        message: b.message,
        created_at: b.created_at,
      }),
    ),
  };
}
