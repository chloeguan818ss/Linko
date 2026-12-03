import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mergeTikTokOembed, parseTikTokOembed, readLink, readPreviewHtml, TIKTOK_OEMBED, tiktokOembedUrl } from "./read-link";
import type { SafeFetchResult } from "./safe-fetch";

// tests/fixtures/tiktok-oembed.json follows the response shape in TikTok's docs
// (developers.tiktok.com/doc/embed-videos): `title` is the video's caption.
const fixture = (name: string) => readFileSync(path.join(__dirname, "../../../tests/fixtures", name), "utf8");
const OEMBED_JSON = fixture("tiktok-oembed.json");
const TIKTOK_PAGE = fixture("tiktok-video.html"); // og: tags only, no caption
const FULL = "https://www.tiktok.com/@jk22er/video/7700338737384836366";

type Reply = { status?: number; body: string; finalUrl?: string } | Error;

/** A fake fetcher that answers by URL and records every URL it was asked for. */
function router(routes: { page: Reply; oembed?: Reply }) {
  const calls: string[] = [];
  const fetcher = async (url: string): Promise<SafeFetchResult> => {
    calls.push(url);
    const reply = url.startsWith(`${TIKTOK_OEMBED}?`) ? routes.oembed : routes.page;
    if (!reply) throw new Error(`unexpected request: ${url}`);
    if (reply instanceof Error) throw reply;
    return {
      url: reply.finalUrl ?? url,
      status: reply.status ?? 200,
      headers: {},
      body: Buffer.from(reply.body),
      truncated: false,
      redirects: [],
    };
  };
  return { fetcher, calls };
}

describe("parseTikTokOembed", () => {
  it("reads title (the caption), author_name and thumbnail_url", () => {
    expect(parseTikTokOembed(OEMBED_JSON)).toEqual({
      title: "Pork and chive dumplings, folded 3 ways 🥟\nfull recipe in bio #dumplings #recipe #cooking",
      author_name: "JK Cooks",
      thumbnail_url: "https://p16-sign.tiktokcdn-us.com/obj/oembed-cover.jpeg",
    });
  });

  it("returns null for HTML, an error object or an empty answer", () => {
    expect(parseTikTokOembed("<html>blocked</html>")).toBeNull();
    expect(parseTikTokOembed('{"code":400,"message":"Something went wrong"}')).toBeNull();
    expect(parseTikTokOembed('{"title":"  ","author_name":""}')).toBeNull();
    expect(parseTikTokOembed("null")).toBeNull();
  });
});

describe("mergeTikTokOembed", () => {
  const og = readPreviewHtml(TIKTOK_PAGE, FULL).fields;

  it("turns the oEmbed title into caption and a one-line title; keeps og author and image", () => {
    const merged = mergeTikTokOembed(og, parseTikTokOembed(OEMBED_JSON)!);
    expect(merged.caption).toContain("#dumplings #recipe");
    expect(merged.title).toBe("Pork and chive dumplings, folded 3 ways 🥟");
    expect(merged.author_name).toBe("JK Cooks");
    expect(merged.image_url).toBe(og.image_url); // og image wins when both exist
    expect(merged.post_id).toBe("7700338737384836366");
  });

  it("falls back to oEmbed author and thumbnail when og had none", () => {
    const empty = { ...og, author_name: null, image_url: null, title: null };
    const merged = mergeTikTokOembed(empty, { title: null, author_name: "JK Cooks", thumbnail_url: "https://x/cover.jpg" });
    expect(merged.author_name).toBe("JK Cooks");
    expect(merged.image_url).toBe("https://x/cover.jpg");
    expect(merged.caption).toBeNull();
    expect(merged.title).toBe("TikTok by JK Cooks");
  });
});

describe("readLink with TikTok oEmbed", () => {
  it("adds the caption from oEmbed to a TikTok read", async () => {
    const { fetcher } = router({ page: { body: TIKTOK_PAGE }, oembed: { body: OEMBED_JSON } });
    const r = await readLink(`${FULL}?is_from_webapp=1&sender_device=pc`, fetcher);
    expect(r.ok).toBe(true);
    expect(r.fields.caption).toContain("folded 3 ways");
    expect(r.fields.title).toBe("Pork and chive dumplings, folded 3 ways 🥟");
    expect(r.fields.author_handle).toBe("jk22er");
  });

  it("asks oEmbed with the clean, URL-encoded post URL (no tracking parameters)", async () => {
    const { fetcher, calls } = router({ page: { body: TIKTOK_PAGE }, oembed: { body: OEMBED_JSON } });
    await readLink(`${FULL}?is_from_webapp=1&sender_device=pc`, fetcher);
    expect(calls).toEqual([FULL, tiktokOembedUrl(FULL)]);
    expect(calls[1]).toBe(`${TIKTOK_OEMBED}?url=${encodeURIComponent(FULL)}`);
    expect(calls[1]).not.toContain("sender_device");
  });

  it("uses the resolved full URL for a short link", async () => {
    const { fetcher, calls } = router({
      page: { body: TIKTOK_PAGE, finalUrl: `${FULL}?_r=1&_t=abc` },
      oembed: { body: OEMBED_JSON },
    });
    const r = await readLink("https://vt.tiktok.com/ZSgKGwbQP/", fetcher);
    expect(calls[1]).toBe(tiktokOembedUrl(FULL));
    expect(r.fields.caption).toContain("#dumplings");
  });

  it("works for TikTok photo posts too", async () => {
    const photo = "https://www.tiktok.com/@tanyasmealss/photo/7699663747467463967";
    const { fetcher, calls } = router({ page: { body: TIKTOK_PAGE, finalUrl: photo }, oembed: { body: OEMBED_JSON } });
    const r = await readLink(photo, fetcher);
    expect(calls[1]).toBe(tiktokOembedUrl(photo));
    expect(r.fields.caption).not.toBeNull();
  });

  it("is ready from oEmbed alone when the og: page gives nothing (blocked or generic page)", async () => {
    const { fetcher } = router({ page: { body: fixture("no-og-title.html") }, oembed: { body: OEMBED_JSON } });
    const r = await readLink(FULL, fetcher);
    expect(r.ok).toBe(true);
    expect(r.fields.caption).toContain("folded 3 ways");
    expect(r.fields.author_name).toBe("JK Cooks");
  });

  it("still asks oEmbed when the page answers 403", async () => {
    const { fetcher } = router({ page: { status: 403, body: "" }, oembed: { body: OEMBED_JSON } });
    const r = await readLink(FULL, fetcher);
    expect(r.ok).toBe(true);
    expect(r.fields.caption).toContain("folded 3 ways");
  });

  describe("oEmbed failing never changes today's result", () => {
    const before = { caption: null, title: "TikTok by JK Cooks", author_name: "JK Cooks" };

    it.each([
      ["HTTP 404", { status: 404, body: "" }],
      ["HTML instead of JSON", { body: "<html></html>" }],
      ["an error object", { body: '{"code":400,"message":"Something went wrong"}' }],
      ["a network error", new Error("ECONNRESET")],
    ] as const)("%s", async (_name, oembed) => {
      const { fetcher } = router({ page: { body: TIKTOK_PAGE }, oembed: oembed as Reply });
      const r = await readLink(FULL, fetcher);
      expect(r.ok).toBe(true);
      expect(r.fields).toMatchObject(before);
    });

    it("a private or deleted video stays a failed read (needs_input)", async () => {
      const { fetcher } = router({ page: { body: fixture("no-og-title.html") }, oembed: { status: 400, body: "" } });
      const r = await readLink(FULL, fetcher);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe("no preview data");
    });
  });

  it("does not ask oEmbed when there is no post id (short link that did not resolve)", async () => {
    const { fetcher, calls } = router({ page: new Error("timed out after 8000 ms") });
    const r = await readLink("https://vm.tiktok.com/ZMabc/", fetcher);
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("never asks TikTok oEmbed for Instagram", async () => {
    const { fetcher, calls } = router({ page: { body: fixture("instagram-reel.html") } });
    const r = await readLink("https://www.instagram.com/reel/DfNFwgZqNn3/", fetcher);
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(1);
  });
});
