import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseMetaTags } from "./og";
import { readLink, readPreviewHtml } from "./read-link";

const fixture = (name: string) => readFileSync(path.join(__dirname, "../../../tests/fixtures", name), "utf8");

describe("parseMetaTags", () => {
  it("reads og tags in either attribute order and decodes entities", () => {
    const ig = parseMetaTags(fixture("instagram-reel.html"));
    expect(ig["og:url"]).toBe("https://www.instagram.com/reel/DfNFwgZqNn3/");
    expect(ig["og:image"]).toContain("stp=dst-jpg&_nc_ht");
    const tt = parseMetaTags(fixture("tiktok-video.html"));
    expect(tt["og:title"]).toBe("JK Cooks on TikTok");
  });
});

describe("readPreviewHtml", () => {
  it("reads an Instagram post: author, handle, caption, image, post id", () => {
    const r = readPreviewHtml(fixture("instagram-reel.html"), "https://www.instagram.com/reel/DfNFwgZqNn3/?psln=x");
    expect(r.ok).toBe(true);
    expect(r.fields).toEqual({
      source_app: "instagram",
      resolved_url: "https://www.instagram.com/reel/DfNFwgZqNn3/",
      post_id: "DfNFwgZqNn3",
      title: "Best matcha latte in LA 🍵",
      caption: "Best matcha latte in LA 🍵\nHidden café on Sawtelle Blvd, open till 10pm",
      image_url: "https://scontent.cdninstagram.com/v/t51.2885-15/abc.jpg?stp=dst-jpg&_nc_ht=scontent",
      author_name: "Sawtelle Eats",
      author_handle: "sawtelle.eats",
    });
  });

  it("reads a TikTok video: author and image, no caption", () => {
    const r = readPreviewHtml(
      fixture("tiktok-video.html"),
      "https://www.tiktok.com/@jk22er/video/7700338737384836366?is_from_webapp=1&sender_device=pc",
    );
    expect(r.ok).toBe(true);
    expect(r.fields).toMatchObject({
      source_app: "tiktok",
      resolved_url: "https://www.tiktok.com/@jk22er/video/7700338737384836366",
      post_id: "7700338737384836366",
      caption: null,
      author_name: "JK Cooks",
      author_handle: "jk22er",
      title: "TikTok by JK Cooks",
    });
    expect(r.fields.image_url).toContain("tiktokcdn.com");
  });

  // Real tags from Amanda's og_probe_results.json (2026-11-09): Instagram answered in Japanese,
  // so og:description has no English "- handle on <date>:" shape. The handle must come from og:url.
  it("reads the Instagram handle from og:url when the description is not in English", () => {
    const html = `<html><head>
      <meta property="og:title" content="Joyce 🏂 诗诗 on Instagram: &quot;Therapy &#10;#fyp #snowboarding #foryou #スノーボード #sunset&quot;" />
      <meta property="og:description" content="「Therapy &#10;#fyp #snowboarding #foryou #スノーボード #sunset」 - 2026年8月28日、「いいね！」210K件、コメント202件 - xpyshishi" />
      <meta property="og:url" content="https://www.instagram.com/xpyshishi/reel/Dcl6VsvtGtL/" />
    </head></html>`;
    const r = readPreviewHtml(html, "https://www.instagram.com/reel/Dcl6VsvtGtL/?srtk=x");
    expect(r.ok).toBe(true);
    expect(r.fields.author_name).toBe("Joyce 🏂 诗诗");
    expect(r.fields.author_handle).toBe("xpyshishi");
    expect(r.fields.post_id).toBe("Dcl6VsvtGtL");
  });

  // Real og:title from `npm run smoke:capture` on 2026-11-19: TikTok added a " · Watch the full video now!" tail.
  it("drops TikTok's ' · Watch the full video now!' tail from the author name", () => {
    const html = `<html><head>
      <meta property="og:title" content="TikTok · Clarissa Bowen · Watch the full video now!" />
      <meta property="og:description" content="" />
    </head></html>`;
    const r = readPreviewHtml(html, "https://www.tiktok.com/@clarissaexplainsitalllll/video/7683770550338030861?_r=1");
    expect(r.ok).toBe(true);
    expect(r.fields.author_name).toBe("Clarissa Bowen");
    expect(r.fields.author_handle).toBe("clarissaexplainsitalllll");
    expect(r.fields.title).toBe("TikTok by Clarissa Bowen");
  });

  it("keeps a plain 'TikTok · Name' title as the name", () => {
    const html = `<html><head><meta property="og:title" content="TikTok · TANYA" /></head></html>`;
    const r = readPreviewHtml(html, "https://www.tiktok.com/@tanyasmealss/photo/7699663747467463967");
    expect(r.fields.author_name).toBe("TANYA");
  });

  it("treats a 200 page without og:title as could not read", () => {
    const r = readPreviewHtml(fixture("no-og-title.html"), "https://www.instagram.com/p/Dfcu8gjEj1p/");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("no preview data");
    expect(r.fields.post_id).toBe("Dfcu8gjEj1p");
  });
});

describe("readLink", () => {
  const fakeFetch = (finalUrl: string, html: string, status = 200) => async () => ({
    url: finalUrl,
    status,
    headers: {},
    body: Buffer.from(html),
    truncated: false,
    redirects: [],
  });

  it("follows a TikTok short link to the full URL", async () => {
    const full = "https://www.tiktok.com/@jk22er/video/7700338737384836366?_r=1&_t=abc";
    const r = await readLink("https://vt.tiktok.com/ZSgKGwbQP/", fakeFetch(full, fixture("tiktok-video.html")));
    expect(r.fields.resolved_url).toBe("https://www.tiktok.com/@jk22er/video/7700338737384836366");
    expect(r.fields.post_id).toBe("7700338737384836366");
  });

  it("never throws: a network failure is a failed read", async () => {
    const r = await readLink("https://www.instagram.com/p/x/", async () => {
      throw new Error("ECONNRESET");
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("ECONNRESET");
  });

  it("an HTTP error is a failed read", async () => {
    const r = await readLink("https://www.instagram.com/p/x/", fakeFetch("https://www.instagram.com/p/x/", "", 404));
    expect(r.ok).toBe(false);
  });
});
