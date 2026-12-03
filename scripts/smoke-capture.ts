/**
 * Runs the real link read (same code as the server) and prints what was read.
 *
 *   npm run smoke:capture -- <url-or-share-text> [more ...]
 *   npm run smoke:capture -- --save-html <url>   # also saves the page to tests/fixtures/live-*.html
 *
 * Needs normal internet access. Uses no database and no secrets.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { previewRequestHeaders } from "../src/lib/capture/preview-request";
import { mergeTikTokOembed, parseTikTokOembed, readPreviewHtml, tiktokOembedUrl } from "../src/lib/capture/read-link";
import { safeFetch } from "../src/lib/capture/safe-fetch";
import { cleanUrl, detectApp, extractFirstUrl, isSupportedApp, parsePostId, storedSourceApp } from "../src/lib/capture/url";

async function main() {
  const args = process.argv.slice(2);
  const saveHtml = args.includes("--save-html");
  const inputs = args.filter((a) => a !== "--save-html");
  if (inputs.length === 0) {
    console.error("Usage: npm run smoke:capture -- [--save-html] <url-or-share-text> [...]");
    process.exit(2);
  }

  for (const input of inputs) {
    console.log("─".repeat(72));
    console.log("input        ", input);
    const url = extractFirstUrl(input);
    if (!url) {
      console.log("result        no http(s) URL found -> the API answers 400");
      continue;
    }
    const app = storedSourceApp(url);
    console.log("url          ", url);
    console.log("detected     ", detectApp(url), app === detectApp(url) ? "" : `(stored as ${app})`);
    console.log("cleaned      ", cleanUrl(url));
    console.log("post_id      ", parsePostId(url) ?? "(none until resolved)");
    if (!isSupportedApp(app)) {
      console.log("result        not read in v1 -> stored as other / needs_input");
      continue;
    }

    const started = Date.now();
    try {
      const res = await safeFetch(cleanUrl(url), { headers: previewRequestHeaders() }); // same request as the app (readLink)
      const ms = Date.now() - started;
      console.log("http         ", res.status, `${ms} ms`, `${res.body.length} bytes${res.truncated ? " (truncated)" : ""}`);
      for (const r of res.redirects) console.log("redirect ->  ", r);
      const read = readPreviewHtml(res.body.toString("utf8"), res.url);
      console.log("result       ", read.ok ? "READ (capture_status ready)" : `NOT READ: ${read.reason} (needs_input)`);
      for (const [k, v] of Object.entries(read.fields)) {
        const text = typeof v === "string" && v.length > 160 ? `${v.slice(0, 157)}...` : v;
        console.log(`  ${k.padEnd(13)}`, JSON.stringify(text));
      }
      if (saveHtml) {
        const dir = path.join(process.cwd(), "tests/fixtures");
        mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `live-${app}-${read.fields.post_id ?? Date.now()}.html`);
        writeFileSync(file, res.body);
        console.log("saved html   ", path.relative(process.cwd(), file));
      }
      // TikTok: the app also asks the oEmbed API for the caption (readLink). Show what it answers.
      if (read.fields.source_app === "tiktok" && read.fields.post_id && read.fields.resolved_url) {
        const oStarted = Date.now();
        try {
          const o = await safeFetch(tiktokOembedUrl(read.fields.resolved_url), { headers: { accept: "application/json" } });
          const parsed = parseTikTokOembed(o.body.toString("utf8"));
          console.log("oembed       ", o.status, `${Date.now() - oStarted} ms`, parsed ? "USABLE" : "NOT USABLE");
          if (parsed) {
            console.log("  oembed title", JSON.stringify(parsed.title));
            const merged = mergeTikTokOembed(read.fields, parsed);
            console.log("after merge   caption:", JSON.stringify(merged.caption?.slice(0, 160)), "| title:", JSON.stringify(merged.title));
          } else {
            console.log("  oembed body ", JSON.stringify(o.body.toString("utf8").slice(0, 200)));
          }
        } catch (e) {
          console.log("oembed        could not fetch:", (e as Error).message);
        }
      }
    } catch (e) {
      console.log("result        NOT READ: could not fetch:", (e as Error).message, `(${Date.now() - started} ms)`);
    }
  }
}

main();
