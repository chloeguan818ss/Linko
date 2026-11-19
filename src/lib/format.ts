/** "just now", "5 min ago", "3 h ago", "2 d ago", then a date. */
export function timeAgo(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "";
  const then = new Date(iso);
  const s = Math.max(0, Math.round((now.getTime() - then.getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return then.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function sourceLabel(app: string | null): string {
  if (app === "instagram") return "Instagram";
  if (app === "tiktok") return "TikTok";
  return "Link";
}

export const PLAN_STATUS_LABELS: Record<string, string> = {
  saved: "Want to",
  scheduled: "In progress",
  done: "Done",
};

/** Text a card leads with: the AI summary, else the title, else "TikTok post" / "Instagram post" / the link's host. */
export function cardHeadline(item: { summary: string | null; title: string | null; source_url: string | null; source_app?: string | null }): string {
  if (item.summary) return item.summary;
  if (item.title) return item.title;
  if (item.source_app === "tiktok" || item.source_app === "instagram") return `${sourceLabel(item.source_app)} post`;
  try {
    return new URL(item.source_url ?? "").hostname.replace(/^www\./, "");
  } catch {
    return "Saved link";
  }
}

export function needsInput(status: string | null): boolean {
  return status === "needs_input" || status === "failed";
}
