import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readPreviewHtml } from "./read-link";

// Real, full preview pages saved on 2026-11-20 with `npm run smoke:capture -- --save-html`
// (see tests/fixtures/README.md). If Instagram or TikTok change their tag text, refresh
// the files with the same command and update the expected values here.
const live = (name: string) => readFileSync(path.join(__dirname, "../../../tests/fixtures", name), "utf8");

// One row per saved page: the file, the URL the server ends on, and what reading it must give.
const CASES = [
  {
    file: "live-instagram-DfNFwgZqNn3.html",
    finalUrl: "https://www.instagram.com/reel/DfNFwgZqNn3/",
    source_app: "instagram",
    post_id: "DfNFwgZqNn3",
    author_name: "Denver Food & Scene",
    author_handle: "denverfoodscene",
    captionStart: "🎄 DENVER’S GERMAN CHRISTMAS MARKET",
  },
  {
    file: "live-instagram-Dfcu8gjEj1p.html",
    finalUrl: "https://www.instagram.com/p/Dfcu8gjEj1p/",
    source_app: "instagram",
    post_id: "Dfcu8gjEj1p",
    author_name: "betty ✿ books & travel",
    author_handle: "betty.bookish",
    captionStart: "No more gate keeping",
  },
  {
    // Description is in Japanese: the handle must come from og:url.
    file: "live-instagram-Dcl6VsvtGtL.html",
    finalUrl: "https://www.instagram.com/reel/Dcl6VsvtGtL/",
    source_app: "instagram",
    post_id: "Dcl6VsvtGtL",
    author_name: "Joyce 🏂 诗诗",
    author_handle: "xpyshishi",
    captionStart: "Therapy",
  },
  {
    // Short link vt.tiktok.com/ZSgKGwbQP resolves to this photo post.
    file: "live-tiktok-7699663747467463967.html",
    finalUrl: "https://www.tiktok.com/@tanyasmealss/photo/7699663747467463967?_r=1",
    source_app: "tiktok",
    post_id: "7699663747467463967",
    author_name: "TANYA",
    author_handle: "tanyasmealss",
    captionStart: null,
  },
  {
    // og:title has the " · Watch the full video now!" tail.
    file: "live-tiktok-7683770550338030861.html",
    finalUrl: "https://www.tiktok.com/@clarissaexplainsitalllll/video/7683770550338030861?_r=1",
    source_app: "tiktok",
    post_id: "7683770550338030861",
    author_name: "Clarissa Bowen",
    author_handle: "clarissaexplainsitalllll",
    captionStart: null,
  },
  {
    file: "live-tiktok-7700338737384836366.html",
    finalUrl: "https://www.tiktok.com/@jk22er/video/7700338737384836366?_r=1",
    source_app: "tiktok",
    post_id: "7700338737384836366",
    author_name: "yeoutoo",
    author_handle: "jk22er",
    captionStart: null,
  },
] as const;

describe("readPreviewHtml on real saved pages", () => {
  // it.each runs the same test once per row; $file puts the file name in each test's title
  it.each(CASES)("$file", (c) => {
    const r = readPreviewHtml(live(c.file), c.finalUrl);
    expect(r.ok).toBe(true);
    expect(r.fields.source_app).toBe(c.source_app);
    expect(r.fields.post_id).toBe(c.post_id);
    expect(r.fields.author_name).toBe(c.author_name);
    expect(r.fields.author_handle).toBe(c.author_handle);
    expect(r.fields.image_url).toMatch(/^https:\/\//);
    if (c.captionStart === null) {
      expect(r.fields.caption).toBeNull(); // TikTok's preview has no caption
    } else {
      expect(r.fields.caption?.startsWith(c.captionStart)).toBe(true);
    }
  });
});
