// Pure helpers for scripts/eval.ts (tested in report.test.ts).

export type Row = { url: string; category: string; subcategory: string };
export type Outcome = {
  row: Row;
  app: string;
  hadCaption: boolean;
  status: "classified" | "not_read" | "nothing_to_read" | "error";
  detail?: string;
  category?: string;
  subcategory?: string;
  summary?: string;
  confidence?: number;
  /** AI's place_name (rows the AI classified). */
  place_name?: string | null;
  /** Google match for that place_name: true/false, or null when Places was not checked. */
  place_match?: boolean | null;
};

/** Minimal CSV parser: commas, quoted fields with "" escapes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export const pct = (n: number, d: number) => (d === 0 ? "n/a" : `${((100 * n) / d).toFixed(1)}% (${n}/${d})`);
const esc = (s: string | undefined) => (s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");

export function buildReport(outcomes: Outcome[], model: string, rulesSource: string): string {
  const n = outcomes.length;
  const catOk = outcomes.filter((o) => o.category === o.row.category).length;
  const subOk = outcomes.filter((o) => o.category === o.row.category && o.subcategory === o.row.subcategory).length;
  const classified = outcomes.filter((o) => o.status === "classified");
  const catOkC = classified.filter((o) => o.category === o.row.category).length;
  const subOkC = classified.filter((o) => o.category === o.row.category && o.subcategory === o.row.subcategory).length;

  const lines: string[] = [];
  lines.push("# Linko classification eval", "");
  lines.push(`- Date: ${new Date().toISOString()}`);
  lines.push(`- Model: \`${model}\``);
  lines.push(`- Rules and examples: ${rulesSource}`);
  lines.push(`- Labeled rows: ${n}; classified: ${classified.length}; not classified: ${n - classified.length}`);
  lines.push(`- Rows with no caption: ${outcomes.filter((o) => !o.hadCaption).length}`, "");
  lines.push("## Accuracy", "");
  lines.push("Over all rows, a row that could not be read or classified counts as wrong. Target: category 85% or higher.", "");
  lines.push("| | all rows | classified rows only |", "| --- | --- | --- |");
  lines.push(`| category | ${pct(catOk, n)} | ${pct(catOkC, classified.length)} |`);
  lines.push(`| category + subcategory | ${pct(subOk, n)} | ${pct(subOkC, classified.length)} |`, "");

  lines.push("## By source app", "", "| source_app | rows | category | category + subcategory | no caption |", "| --- | --- | --- | --- | --- |");
  for (const app of [...new Set(outcomes.map((o) => o.app))].sort()) {
    const g = outcomes.filter((o) => o.app === app);
    const c = g.filter((o) => o.category === o.row.category).length;
    const s = g.filter((o) => o.category === o.row.category && o.subcategory === o.row.subcategory).length;
    lines.push(`| ${app} | ${g.length} | ${pct(c, g.length)} | ${pct(s, g.length)} | ${g.filter((o) => !o.hadCaption).length} |`);
  }

  const cats = ["place", "learn", "other"];
  const predicted = [...cats, "(none)"];
  lines.push("", "## Category confusion (rows = labeled, columns = AI)", "", `| labeled \\ AI | ${predicted.join(" | ")} |`, `| --- | ${predicted.map(() => "---").join(" | ")} |`);
  for (const want of [...new Set([...cats, ...outcomes.map((o) => o.row.category)])]) {
    const g = outcomes.filter((o) => o.row.category === want);
    if (!g.length && !cats.includes(want)) continue;
    lines.push(`| ${want} | ${predicted.map((p) => g.filter((o) => (o.category ?? "(none)") === p).length).join(" | ")} |`);
  }

  const labeledPlace = outcomes.filter((o) => o.row.category === "place");
  const withName = labeledPlace.filter((o) => o.place_name);
  const checked = withName.filter((o) => o.place_match !== null && o.place_match !== undefined);
  const matched = checked.filter((o) => o.place_match === true);
  lines.push("", "## Places (rows labeled place)", "");
  lines.push(`- Rows labeled place: ${labeledPlace.length}`);
  lines.push(`- Got a place_name from the AI: ${pct(withName.length, labeledPlace.length)}`);
  lines.push(
    checked.length === withName.length
      ? `- Of those, got a Google match: ${pct(matched.length, withName.length)}`
      : `- Of those, got a Google match: ${pct(matched.length, checked.length)} of the ${checked.length} checked (${withName.length - checked.length} not checked: Places not configured or daily cap reached)`,
  );

  const misses = outcomes.filter((o) => !(o.category === o.row.category && o.subcategory === o.row.subcategory));
  lines.push("", `## Misses (${misses.length})`, "", "| url | labeled | AI | confidence | AI summary / problem |", "| --- | --- | --- | --- | --- |");
  for (const o of misses) {
    const got = o.status === "classified" ? `${o.category} / ${o.subcategory}` : `(${o.status})`;
    lines.push(`| ${esc(o.row.url)} | ${o.row.category} / ${o.row.subcategory} | ${got} | ${o.confidence ?? ""} | ${esc(o.summary ?? o.detail)} |`);
  }
  return `${lines.join("\n")}\n`;
}
