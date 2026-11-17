import { describe, expect, it } from "vitest";
import { cleanUrl, detectApp, extractFirstUrl, isTikTokShortLink, parsePostId, parseTikTokHandle, storedSourceApp } from "./url";

const IG_REEL = "https://www.instagram.com/reel/DfNFwgZqNn3/?psln=aBcD123&igsh=MTc4MmM1YmI2Ng==";
const IG_POST = "https://www.instagram.com/p/Dfcu8gjEj1p/?rpxt=xyz&img_index=1";
const TT_SHORT = "https://vt.tiktok.com/ZSgKGwbQP/";
const TT_FULL = "https://www.tiktok.com/@jk22er/video/7700338737384836366?is_from_webapp=1&sender_device=pc";
const XHS_SHARE =
  "64 小红书用户发布了一篇小红书笔记，快来看吧！ 😆 aBcDeF 😆 http://xhslink.com/a/AbCdEfGh1234，复制本条信息，打开【小红书】App查看精彩内容！";

describe("extractFirstUrl", () => {
  it("returns a bare URL unchanged", () => {
    expect(extractFirstUrl(IG_REEL)).toBe(IG_REEL);
  });

  it("finds the URL inside share text", () => {
    expect(extractFirstUrl(`Check this out! ${TT_SHORT} via TikTok`)).toBe(TT_SHORT);
    expect(extractFirstUrl(`Look (${IG_POST}).`)).toBe(IG_POST);
  });

  it("finds the URL after Chinese text and stops at Chinese punctuation", () => {
    expect(extractFirstUrl(XHS_SHARE)).toBe("http://xhslink.com/a/AbCdEfGh1234");
  });

  it("returns null when there is no URL", () => {
    expect(extractFirstUrl("just a note")).toBeNull();
    expect(extractFirstUrl("ftp://example.com/file")).toBeNull();
  });
});

describe("detectApp / storedSourceApp", () => {
  it("detects Instagram and TikTok, including short links", () => {
    expect(detectApp(IG_REEL)).toBe("instagram");
    expect(detectApp(IG_POST)).toBe("instagram");
    expect(detectApp(TT_SHORT)).toBe("tiktok");
    expect(detectApp(TT_FULL)).toBe("tiktok");
    expect(detectApp("https://instagram.com/p/x/")).toBe("instagram");
  });

  it("recognizes Xiaohongshu but stores it as other in v1", () => {
    const url = extractFirstUrl(XHS_SHARE)!;
    expect(detectApp(url)).toBe("xiaohongshu");
    expect(storedSourceApp(url)).toBe("other");
  });

  it("does not match look-alike hosts", () => {
    expect(detectApp("https://notinstagram.com/p/abc/")).toBe("other");
    expect(detectApp("https://tiktok.com.evil.example/@a/video/1")).toBe("other");
  });
});

describe("cleanUrl", () => {
  it("drops all query parameters from Instagram and TikTok links", () => {
    expect(cleanUrl(IG_REEL)).toBe("https://www.instagram.com/reel/DfNFwgZqNn3/");
    expect(cleanUrl(IG_POST)).toBe("https://www.instagram.com/p/Dfcu8gjEj1p/");
    expect(cleanUrl(TT_FULL)).toBe("https://www.tiktok.com/@jk22er/video/7700338737384836366");
  });

  it("drops only tracking parameters from other links", () => {
    expect(cleanUrl("https://example.com/a?id=5&utm_source=ig&fbclid=x#top")).toBe("https://example.com/a?id=5");
  });
});

describe("parsePostId", () => {
  it("reads Instagram ids from /reel/ and /p/", () => {
    expect(parsePostId(IG_REEL)).toBe("DfNFwgZqNn3");
    expect(parsePostId(IG_POST)).toBe("Dfcu8gjEj1p");
  });

  it("reads the TikTok number after /video/ or /photo/", () => {
    expect(parsePostId(TT_FULL)).toBe("7700338737384836366");
    expect(parsePostId("https://www.tiktok.com/@a/photo/7400000000000000001")).toBe("7400000000000000001");
  });

  it("has no id for short links until they are followed", () => {
    expect(parsePostId(TT_SHORT)).toBeNull();
    expect(isTikTokShortLink(TT_SHORT)).toBe(true);
    expect(isTikTokShortLink("https://www.tiktok.com/t/ZTabc123/")).toBe(true);
    expect(isTikTokShortLink(TT_FULL)).toBe(false);
  });

  it("has no id for other sources", () => {
    expect(parsePostId(extractFirstUrl(XHS_SHARE)!)).toBeNull();
  });

  it("reads the TikTok handle from the full URL", () => {
    expect(parseTikTokHandle(TT_FULL)).toBe("jk22er");
  });
});
