export type SourceApp = "instagram" | "tiktok" | "xiaohongshu" | "other";

/** v1 reads only these. Everything else is stored as source_app "other" / needs_input. */
export const SUPPORTED_APPS = ["instagram", "tiktok"] as const;

/**
 * The Shortcut's "link" may carry extra text around the URL (share text,
 * Chinese text before a Xiaohongshu link, ...). Returns the first http(s) URL.
 */
export function extractFirstUrl(text: string): string | null {
  // Stops at spaces, quotes (straight and curly, as iOS share text uses) and Chinese punctuation.
  const match = text.match(/https?:\/\/[^\s<>"'“”‘’，。、！？「」【】（）]+/i);
  if (!match) return null;
  // Drop trailing punctuation that is almost never part of a URL.
  const raw = match[0].replace(/[.,;:!?)\]}>]+$/, "");
  try {
    return new URL(raw).toString();
  } catch {
    return null;
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\.|^m\./, "");
  } catch {
    return "";
  }
}

function hostIs(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** Which app a link belongs to, by host. Xiaohongshu is recognized but not read in v1. */
export function detectApp(url: string): SourceApp {
  const host = hostOf(url);
  if (hostIs(host, "instagram.com") || host === "instagr.am") return "instagram";
  if (hostIs(host, "tiktok.com")) return "tiktok";
  if (hostIs(host, "xiaohongshu.com") || hostIs(host, "xhslink.com")) return "xiaohongshu";
  return "other";
}

/** The source_app value stored in v1: only Instagram and TikTok; anything else is "other". */
export function storedSourceApp(url: string): SourceApp {
  const app = detectApp(url);
  return app === "instagram" || app === "tiktok" ? app : "other";
}

export function isSupportedApp(app: SourceApp): app is (typeof SUPPORTED_APPS)[number] {
  return (SUPPORTED_APPS as readonly string[]).includes(app);
}

/** TikTok short links that must be followed to the full URL. */
export function isTikTokShortLink(url: string): boolean {
  const host = hostOf(url);
  if (host === "vt.tiktok.com" || host === "vm.tiktok.com") return true;
  if (host === "tiktok.com") return /^\/t\/[^/]+/.test(new URL(url).pathname);
  return false;
}

const TRACKING_PARAMS = /^(utm_.*|fbclid|gclid|igsh|igshid|si|_r|_t|ref|ref_src|share_.*|is_from_webapp|sender_device|is_copy_url|web_id|psln|rpxt|xmt|xsec_.*)$/i;

/**
 * Removes tracking from a URL for storage. Instagram and TikTok post URLs need
 * no query at all, so it is dropped entirely; for other links only known
 * tracking parameters are removed. The fragment is always dropped.
 */
export function cleanUrl(url: string): string {
  const u = new URL(url);
  u.hash = "";
  const app = detectApp(url);
  if (app === "instagram" || app === "tiktok") {
    u.search = "";
  } else {
    for (const key of [...u.searchParams.keys()]) if (TRACKING_PARAMS.test(key)) u.searchParams.delete(key);
  }
  if (u.hostname === "instagram.com" || u.hostname === "m.instagram.com") u.hostname = "www.instagram.com";
  return u.toString();
}

/** Instagram: id from /p/<id>/, /reel/<id>/, /reels/<id>/, /tv/<id>/. TikTok: number after /video/ or /photo/. */
export function parsePostId(url: string): string | null {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return null;
  }
  const app = detectApp(url);
  if (app === "instagram") {
    return path.match(/\/(?:p|reels?|tv)\/([A-Za-z0-9_-]+)/)?.[1] ?? null;
  }
  if (app === "tiktok") {
    return path.match(/\/(?:video|photo)\/(\d+)/)?.[1] ?? null;
  }
  return null;
}

/**
 * Instagram canonical post URLs (og:url) carry the handle: /<handle>/reel/<id>/.
 * More reliable than og:description, whose wording changes with the page language.
 */
export function parseInstagramHandle(url: string): string | null {
  try {
    // ^/([A-Za-z0-9._]{1,30})/ = the first path segment, only if a post segment (p, reel, reels, tv) follows it
    return new URL(url).pathname.match(/^\/([A-Za-z0-9._]{1,30})\/(?:p|reels?|tv)\//)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** TikTok full URLs carry the handle: /@handle/video/... */
export function parseTikTokHandle(url: string): string | null {
  try {
    return new URL(url).pathname.match(/^\/@([^/]+)/)?.[1] ?? null;
  } catch {
    return null;
  }
}
