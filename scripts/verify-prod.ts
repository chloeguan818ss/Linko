/**
 * npm run verify:prod -- <base-url> <capture-code> [--instagram=<url>] [--tiktok=<url>]
 *
 * Posts one public Instagram link and one public TikTok link to <base-url>/api/capture
 * with your capture code, then polls POST /api/capture/status until each save is no
 * longer processing or 60 seconds pass. Prints seconds taken, capture_status,
 * category, summary and whether a location was found. Exits 1 if either save is
 * not ready or took longer than 60 seconds.
 *
 * Default links are the public example posts in TikTok's and Meta's own embed
 * documentation; pass your own with --instagram= / --tiktok=. A link you already
 * saved returns the existing save, so its original timing (ready_at - saved_at)
 * is shown instead.
 */
const LIMIT_S = 60;
const DEFAULTS = {
  instagram: "https://www.instagram.com/p/fA9uwTtkSN/", // Meta's Instagram oEmbed documentation example
  tiktok: "https://www.tiktok.com/@scout2015/video/6718335390845095173", // TikTok's embed documentation example
};

type Status = {
  ok: boolean;
  capture_status?: string;
  capture_error?: string | null;
  category?: string | null;
  subcategory?: string | null;
  summary?: string | null;
  location_found?: boolean;
  saved_at?: string;
  ready_at?: string | null;
  error?: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post<T>(url: string, body: unknown): Promise<{ status: number; json: T }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}, not JSON` }))) as T;
  return { status: res.status, json };
}

async function check(base: string, code: string, label: string, link: string) {
  const started = Date.now();
  const saved = await post<{ ok: boolean; id?: string; duplicate?: boolean; message?: string; error?: string }>(`${base}/api/capture`, { link, code });
  if (!saved.json.ok || !saved.json.id) {
    return { label, link, pass: false, lines: [`capture failed: HTTP ${saved.status} ${saved.json.error ?? ""}`.trim()] };
  }
  const id = saved.json.id;
  let status: Status = { ok: false };
  while (true) {
    status = (await post<Status>(`${base}/api/capture/status`, { code, id })).json;
    if (!status.ok || status.capture_status !== "processing" || Date.now() - started > LIMIT_S * 1000) break;
    await sleep(2000);
  }
  const wall = (Date.now() - started) / 1000;
  const server = status.ready_at && status.saved_at ? (new Date(status.ready_at).getTime() - new Date(status.saved_at).getTime()) / 1000 : null;
  const seconds = saved.json.duplicate ? server : (server ?? wall);
  const pass = status.capture_status === "ready" && seconds !== null && seconds <= LIMIT_S;
  return {
    label,
    link,
    pass,
    lines: [
      `seconds:   ${seconds === null ? "n/a" : seconds.toFixed(1)}${
        saved.json.duplicate
          ? " (already saved before; that save's saved_at to ready_at)"
          : server !== null
            ? ` (saved_at to ready_at on the server; ${wall.toFixed(1)} s by this script's clock)`
            : ` (by this script's clock; the save never became ready)`
      }`,
      `status:    ${status.capture_status ?? `unknown (${status.error ?? "no status"})`}${status.capture_error ? ` (${status.capture_error})` : ""}`,
      `category:  ${status.category ?? "-"}${status.subcategory ? ` / ${status.subcategory}` : ""}`,
      `summary:   ${status.summary ?? "-"}`,
      `location:  ${status.location_found ? "found" : "not found"}`,
    ],
  };
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
  const [base, code] = args.filter((a) => !a.startsWith("--"));
  if (!base || !code) {
    console.error("Usage: npm run verify:prod -- <base-url> <capture-code> [--instagram=<url>] [--tiktok=<url>]");
    process.exit(2);
  }
  const root = base.replace(/\/+$/, "");
  const health = await fetch(`${root}/api/health`).then((r) => r.json()).catch((e: Error) => ({ ok: false, error: e.message }));
  console.log(`health: ${JSON.stringify(health)}`);

  const results = await Promise.all([
    check(root, code, "Instagram", flag("instagram") ?? DEFAULTS.instagram),
    check(root, code, "TikTok", flag("tiktok") ?? DEFAULTS.tiktok),
  ]);
  for (const r of results) {
    console.log(`\n${r.pass ? "PASS" : "FAIL"}  ${r.label}  ${r.link}`);
    for (const line of r.lines) console.log(`  ${line}`);
  }
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${failed === 0 ? "All saves ready within 60 seconds." : `${failed} of ${results.length} failed (not ready, or slower than 60 seconds).`}`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
