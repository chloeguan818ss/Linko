/**
 * Category accuracy eval.
 *
 *   npm run eval
 *
 * Reads eval/labeled_saves.csv (url,category,subcategory), runs the real capture
 * (link read) and classify on each row, and writes eval/report.md. Captured
 * inputs (preview fields + cover image) are cached in eval/cache/, so a rerun
 * after a prompt change only costs AI calls. Delete eval/cache/ to re-capture.
 *
 * Needs ANTHROPIC_API_KEY and AI_MODEL (read from the environment or .env.local).
 * With GOOGLE_PLACES_API_KEY it also looks up the AI's place_name for rows
 * labeled place (cached in eval/cache/, at most DAILY_PLACES_CAP calls per run).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { classifyItem, fetchCoverImage, type CoverImage } from "../src/lib/ai/classify";
import { loadCategoryRules } from "../src/lib/ai/prompt";
import { readLink, type ReadResult } from "../src/lib/capture/read-link";
import { extractFirstUrl, isSupportedApp, storedSourceApp } from "../src/lib/capture/url";
import { buildReport, parseCsv, pct, type Outcome, type Row } from "../src/lib/eval/report";
import { DAILY_PLACES_CAP, findPlace } from "../src/lib/places";

const ROOT = process.cwd();
const CSV = path.join(ROOT, "eval/labeled_saves.csv");
const CACHE = path.join(ROOT, "eval/cache");
const REPORT = path.join(ROOT, "eval/report.md");
const HEADER = "url,category,subcategory";

type Cached = { url: string; read: ReadResult; image: CoverImage | null; captured_at: string };

function readRows(): Row[] | null {
  if (!existsSync(CSV)) {
    mkdirSync(path.dirname(CSV), { recursive: true });
    writeFileSync(CSV, `${HEADER}\n`);
    return null;
  }
  const [header, ...rest] = parseCsv(readFileSync(CSV, "utf8"));
  const cols = (header ?? []).map((h) => h.trim().toLowerCase());
  const at = (name: string) => cols.indexOf(name);
  if (at("url") < 0 || at("category") < 0 || at("subcategory") < 0) {
    throw new Error(`eval/labeled_saves.csv must have the header: ${HEADER}`);
  }
  return rest.map((r) => ({
    url: (r[at("url")] ?? "").trim(),
    category: (r[at("category")] ?? "").trim().toLowerCase(),
    subcategory: (r[at("subcategory")] ?? "").trim().toLowerCase(),
  })).filter((r) => r.url);
}

async function capture(url: string): Promise<Cached> {
  const file = path.join(CACHE, `${createHash("sha256").update(url).digest("hex").slice(0, 20)}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as Cached;
  const link = extractFirstUrl(url) ?? url;
  const read: ReadResult = isSupportedApp(storedSourceApp(link))
    ? await readLink(link)
    : { ok: false, reason: "unsupported source", fields: { source_app: "other", resolved_url: link, post_id: null, title: null, caption: null, image_url: null, author_name: null, author_handle: null } };
  const image = await fetchCoverImage(read.fields.image_url);
  const cached: Cached = { url, read, image, captured_at: new Date().toISOString() };
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify(cached));
  return cached;
}

let placesCalls = 0;

/** Google match for a place_name: true/false, or null when Places is not configured or the cap is reached. Cached. */
async function placeMatch(placeName: string, locationHint: string | null): Promise<boolean | null> {
  if (!process.env.GOOGLE_PLACES_API_KEY) return null;
  const key = `place-${createHash("sha256").update(`${placeName}|${locationHint ?? ""}`).digest("hex").slice(0, 20)}`;
  const file = path.join(CACHE, `${key}.json`);
  if (existsSync(file)) return (JSON.parse(readFileSync(file, "utf8")) as { match: boolean }).match;
  const r = await findPlace(
    { place_name: placeName, location_hint: locationHint, author_name: null },
    { useCall: async () => ++placesCalls <= DAILY_PLACES_CAP },
  );
  if (r.status !== "ok") return null;
  mkdirSync(CACHE, { recursive: true });
  // Only whether Google matched is cached, not Google's place data.
  writeFileSync(file, JSON.stringify({ match: r.value.length > 0 }));
  return r.value.length > 0;
}

async function main() {
  const envFile = path.join(ROOT, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const rows = readRows();
  if (!rows || rows.length === 0) {
    console.log(
      `eval/labeled_saves.csv has no labeled rows${rows ? "" : " (created an empty template with the header)"}.\n` +
        `Melia needs to fill it from her 30 labeled saves: one row per save, header "${HEADER}".\n` +
        "Format: eval/README.md. Then rerun: npm run eval",
    );
    return;
  }
  const model = process.env.AI_MODEL;
  if (!model || !(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)) {
    console.error("Set ANTHROPIC_API_KEY and AI_MODEL (in .env.local or the environment) to run the eval.");
    process.exit(1);
  }

  const { source } = loadCategoryRules();
  const outcomes: Outcome[] = [];
  for (const [i, row] of rows.entries()) {
    const cached = await capture(row.url);
    const f = cached.read.fields;
    const base = { row, app: f.source_app, hadCaption: Boolean(f.caption) };
    process.stdout.write(`[${i + 1}/${rows.length}] ${f.source_app} ${row.url.slice(0, 60)} ... `);
    if (!cached.read.ok) {
      outcomes.push({ ...base, status: "not_read", detail: cached.read.reason });
      console.log(`not read (${cached.read.reason})`);
      continue;
    }
    try {
      const r = await classifyItem(
        { source_app: f.source_app, title: f.title, caption: f.caption, author_name: f.author_name, user_note: null, image_url: f.image_url },
        { model, fetchImage: async () => cached.image, log: () => {} },
      );
      if (r.kind === "nothing_to_read") {
        outcomes.push({ ...base, status: "nothing_to_read", detail: "nothing to read" });
        console.log("nothing to read");
      } else {
        const c = r.classification;
        const match = row.category === "place" && c.place_name ? await placeMatch(c.place_name, c.location_hint) : null;
        outcomes.push({ ...base, status: "classified", category: c.category, subcategory: c.subcategory, summary: c.summary, confidence: c.confidence, place_name: c.place_name, place_match: match });
        console.log(`${c.category} / ${c.subcategory}${c.category === row.category ? "" : `  (labeled ${row.category})`}`);
      }
    } catch (e) {
      outcomes.push({ ...base, status: "error", detail: (e as Error).message });
      console.log(`error: ${(e as Error).message}`);
    }
  }
  writeFileSync(REPORT, buildReport(outcomes, model, source));
  const catOk = outcomes.filter((o) => o.category === o.row.category).length;
  console.log(`\nCategory accuracy: ${pct(catOk, outcomes.length)}. Report: eval/report.md`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
