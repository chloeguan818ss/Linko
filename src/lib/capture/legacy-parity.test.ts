/**
 * Behaviours of Amanda's prototype (legacy/capture.py, legacy/test_server.py) that
 * Linko must keep. Comparison: docs/capture-vs-legacy.md.
 */
import { describe, expect, it, vi } from "vitest";
import { readLink } from "./read-link";
import { cleanUrl, detectApp, extractFirstUrl, parsePostId, parseInstagramHandle, parseTikTokHandle } from "./url";

describe("find_link: the first http(s) link in the shared text, without trailing punctuation or quotes", () => {
  it.each([
    ["Check this out https://www.instagram.com/p/Dfcu8gjEj1p/!", "https://www.instagram.com/p/Dfcu8gjEj1p/"],
    ["(https://www.instagram.com/p/Dfcu8gjEj1p/).", "https://www.instagram.com/p/Dfcu8gjEj1p/"],
    ['"https://www.tiktok.com/t/ZPLu8GWmr/"', "https://www.tiktok.com/t/ZPLu8GWmr/"],
    ["“https://www.tiktok.com/t/ZPLu8GWmr/”", "https://www.tiktok.com/t/ZPLu8GWmr/"],
    ["‘https://www.instagram.com/reel/DHURVvnSq9E/’ so cute", "https://www.instagram.com/reel/DHURVvnSq9E/"],
  ])("%s", (text, url) => {
    expect(extractFirstUrl(text)).toBe(url);
  });

  it("no link -> nothing (the prototype raises 'no link found in shared text'; Linko answers 400)", () => {
    expect(extractFirstUrl("just a note")).toBeNull();
  });
});

describe("clean_link: drop the whole query and fragment for Instagram and TikTok", () => {
  it.each([
    ["https://www.instagram.com/reel/DHURVvnSq9E/?exln=MTg1Zm81ZjZub3RuOA==", "https://www.instagram.com/reel/DHURVvnSq9E/"],
    ["https://www.instagram.com/reel/Dd7XIlNSmnc/?igsh=abc#x", "https://www.instagram.com/reel/Dd7XIlNSmnc/"],
    ["https://www.tiktok.com/@jk22er/video/7700338737384836366?is_from_webapp=1&sender_device=pc", "https://www.tiktok.com/@jk22er/video/7700338737384836366"],
  ])("%s", (url, clean) => {
    expect(cleanUrl(url)).toBe(clean);
  });

  it("the page is requested with the clean link, as in the prototype (clean before fetch)", async () => {
    const fetcher = vi.fn(async (url: string) => ({ url, status: 200, headers: {}, body: Buffer.from("<html></html>"), truncated: false, redirects: [] }));
    await readLink("https://www.instagram.com/reel/DHURVvnSq9E/?igsh=SHARERID&utm_source=ig", fetcher);
    expect(fetcher).toHaveBeenCalledWith("https://www.instagram.com/reel/DHURVvnSq9E/");
  });
});

describe("identify: app and post id, including canonical URLs with the handle in front", () => {
  it.each([
    ["https://www.instagram.com/denverfoodscene/reel/DfNFwgZqNn3/", "instagram", "DfNFwgZqNn3"],
    ["https://www.instagram.com/reels/DfNFwgZqNn3/", "instagram", "DfNFwgZqNn3"],
    ["https://www.instagram.com/tv/DfNFwgZqNn3/", "instagram", "DfNFwgZqNn3"],
    ["https://www.tiktok.com/@tanyasmealss/photo/7699663747467463967", "tiktok", "7699663747467463967"],
  ])("%s", (url, app, id) => {
    expect(detectApp(url)).toBe(app);
    expect(parsePostId(url)).toBe(id);
  });

  it("handles come from the canonical URL", () => {
    expect(parseInstagramHandle("https://www.instagram.com/betty.bookish/p/Dfcu8gjEj1p/")).toBe("betty.bookish");
    expect(parseTikTokHandle("https://www.tiktok.com/@clarissaexplainsitalllll/video/7683770550338030861")).toBe("clarissaexplainsitalllll");
  });
});
