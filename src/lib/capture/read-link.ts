import { parseMetaTags } from "./og";
import { previewRequestHeaders } from "./preview-request";
import { safeFetch, type SafeFetchResult } from "./safe-fetch";
import {
  cleanUrl,
  detectApp,
  parseInstagramHandle,
  parsePostId,
  parseTikTokHandle,
  storedSourceApp,
  type SourceApp,
} from "./url";

export type ReadFields = {
  source_app: SourceApp;
  resolved_url: string | null;
  post_id: string | null;
  title: string | null;
  caption: string | null;
  image_url: string | null;
  author_name: string | null;
  author_handle: string | null;
};

export type ReadResult =
  | { ok: true; fields: ReadFields }
  /** Could not read. Never a server error: the item becomes needs_input. Fields hold what is known. */
  | { ok: false; reason: string; fields: ReadFields };

type Fetcher = (url: string) => Promise<SafeFetchResult>;

/** TikTok's public oEmbed endpoint (developers.tiktok.com/doc/embed-videos). No key, no login. */
export const TIKTOK_OEMBED = "https://www.tiktok.com/oembed";

export function tiktokOembedUrl(postUrl: string): string {
  return `${TIKTOK_OEMBED}?url=${encodeURIComponent(postUrl)}`;
}

// The oEmbed API is an official endpoint, so it is asked honestly (no preview-bot user agent).
const defaultFetcher: Fetcher = (url) =>
  url.startsWith(`${TIKTOK_OEMBED}?`)
    ? safeFetch(url, { headers: { accept: "application/json" }, maxBytes: 256 * 1024, timeoutMs: 5000 })
    : safeFetch(url, { headers: previewRequestHeaders() });

/** Generic titles the sites use when there is no real post behind the link. */
const GENERIC_TITLES = /^(instagram|tiktok|tiktok - make your day|login • instagram|instagram photos and videos)$/i;

function emptyFields(url: string | null): ReadFields {
  return {
    source_app: url ? storedSourceApp(url) : "other",
    resolved_url: url ? cleanUrl(url) : null,
    post_id: url ? parsePostId(url) : null,
    title: null,
    caption: null,
    image_url: null,
    author_name: null,
    author_handle: null,
  };
}

function clip(s: string | null | undefined, max: number): string | null {
  if (!s) return null;
  const t = s.trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/**
 * Instagram og: shapes (via the preview bot):
 *   og:title       = `Author Name on Instagram: "caption"`
 *   og:description = `1,234 likes, 5 comments - handle on March 3, 2026: "caption". `
 */
export function readInstagramTags(tags: Record<string, string>, url: string): ReadFields {
  const fields = emptyFields(url);
  const ogTitle = tags["og:title"] ?? "";
  const desc = tags["og:description"] ?? tags["description"] ?? "";

  const titleMatch = ogTitle.match(/^(.*?) on Instagram(?::\s*["“]([\s\S]*?)["”]?\s*)?$/);
  fields.author_name = clip(titleMatch?.[1], 200);

  // Handle: the canonical URL first (works in every page language), then the English description shape.
  const handleMatch = desc.match(/-\s*([A-Za-z0-9._]{1,30}) on [^:]+:\s*/) ?? desc.match(/\(@([A-Za-z0-9._]{1,30})\)/);
  const ogUrl = tags["og:url"];
  fields.author_handle =
    (ogUrl ? parseInstagramHandle(ogUrl) : null) ?? parseInstagramHandle(url) ?? handleMatch?.[1] ?? null;

  const descCaption = desc.match(/:\s*["“]([\s\S]*?)["”]\.?\s*$/)?.[1];
  fields.caption = clip(descCaption ?? titleMatch?.[2] ?? null, 5000);
  fields.image_url = tags["og:image"] ?? null;

  const firstLine = fields.caption?.split("\n").find((l) => l.trim()) ?? null;
  fields.title = clip(firstLine, 120) ?? clip(ogTitle, 120);
  const canonical = tags["og:url"];
  if (canonical && detectApp(canonical) === "instagram") {
    fields.resolved_url = cleanUrl(canonical);
    fields.post_id = parsePostId(canonical) ?? fields.post_id;
  }
  return fields;
}

/**
 * TikTok og: shapes: author and image, but no caption.
 *   og:title = `Author Name on TikTok` | `TikTok · Author Name` | `Author Name (@handle) | TikTok`
 *              | `TikTok · Author Name · Watch the full video now!` (seen live 2026-11-19; the tail is dropped)
 * The handle comes from the full URL (/@handle/video/<id>).
 */
export function readTikTokTags(tags: Record<string, string>, url: string): ReadFields {
  const fields = emptyFields(url);
  const ogTitle = tags["og:title"] ?? "";
  const name =
    ogTitle.match(/^(.*?)\s*\(@[^)]+\)\s*[|·-]\s*TikTok/i)?.[1] ??
    ogTitle.match(/^(.*?) on TikTok$/i)?.[1] ??
    // (.*?) = the name, stopping before an optional " · <anything>" tail such as " · Watch the full video now!"
    ogTitle.match(/^TikTok\s*[·|-]\s*(.*?)(?:\s+[·|]\s+.*)?$/i)?.[1] ??
    null;
  fields.author_name = clip(name, 200);
  fields.author_handle = parseTikTokHandle(url) ?? ogTitle.match(/\(@([^)]+)\)/)?.[1] ?? null;
  fields.image_url = tags["og:image"] ?? null;
  // Only a real description counts as a caption, not TikTok's generic text.
  const desc = tags["og:description"] ?? "";
  fields.caption = /tiktok - make your day|watch the latest video|^$/i.test(desc) ? null : clip(desc, 5000);
  fields.title = clip(fields.caption?.split("\n")[0], 120) ?? clip(name ? `TikTok by ${name}` : ogTitle, 120);
  return fields;
}

export type TikTokOembed = { title: string | null; author_name: string | null; thumbnail_url: string | null };

/** Parses a TikTok oEmbed JSON body. Returns null for anything that is not a usable oEmbed answer. */
export function parseTikTokOembed(body: string): TikTokOembed | null {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const out = { title: str(d.title), author_name: str(d.author_name), thumbnail_url: str(d.thumbnail_url) };
  return out.title || out.author_name || out.thumbnail_url ? out : null;
}

/**
 * Adds oEmbed data to what the og: tags gave. oEmbed's `title` is the video's caption,
 * which the og: tags never carry, so it becomes the caption and the title. The og:
 * values win for the author and image when both exist (they are what Linko showed before).
 */
export function mergeTikTokOembed(fields: ReadFields, o: TikTokOembed): ReadFields {
  const caption = clip(o.title, 5000);
  const author = fields.author_name ?? clip(o.author_name, 200);
  return {
    ...fields,
    caption: caption ?? fields.caption,
    title: clip(caption?.split("\n").find((l) => l.trim()), 120) ?? fields.title ?? clip(author ? `TikTok by ${author}` : null, 120),
    author_name: author,
    image_url: fields.image_url ?? o.thumbnail_url,
  };
}

/** Asks TikTok's oEmbed API for the post. Never throws: null when it cannot help. */
async function fetchTikTokOembed(postUrl: string, fetcher: Fetcher): Promise<TikTokOembed | null> {
  try {
    const res = await fetcher(tiktokOembedUrl(postUrl));
    if (res.status >= 400) return null;
    return parseTikTokOembed(res.body.toString("utf8"));
  } catch {
    return null;
  }
}

/** Turns a fetched preview page into fields. A missing og:title means "could not read". */
export function readPreviewHtml(html: string, finalUrl: string): ReadResult {
  const tags = parseMetaTags(html);
  const app = detectApp(finalUrl);
  const ogTitle = tags["og:title"];
  if (!ogTitle || GENERIC_TITLES.test(ogTitle)) {
    return { ok: false, reason: "no preview data", fields: emptyFields(finalUrl) };
  }
  const fields = app === "instagram" ? readInstagramTags(tags, finalUrl) : readTikTokTags(tags, finalUrl);
  return { ok: true, fields };
}

/**
 * Resolves and reads a supported link. Follows short links (TikTok vt./vm./t/),
 * strips tracking, and returns what the preview tags say. Never throws for a
 * failed read: 200 for a deleted or private post with no og:title is "no preview data".
 */
export async function readLink(sourceUrl: string, fetcher: Fetcher = defaultFetcher): Promise<ReadResult> {
  let res: SafeFetchResult;
  try {
    // Tracking parameters (e.g. Instagram's igsh, which identifies who shared) are dropped
    // before the request, as in Amanda's prototype (legacy/capture.py, clean_link before fetch).
    res = await fetcher(cleanUrl(sourceUrl));
  } catch (e) {
    return { ok: false, reason: `could not fetch: ${(e as Error).message}`, fields: emptyFields(sourceUrl) };
  }
  const finalUrl = res.url;
  const read: ReadResult =
    res.status >= 400
      ? { ok: false, reason: `HTTP ${res.status}`, fields: emptyFields(finalUrl) }
      : readPreviewHtml(res.body.toString("utf8"), finalUrl);

  // TikTok: the og: tags carry no caption, so also ask the oEmbed API, with the full
  // (resolved, cleaned) post URL. Only when a post id is known, i.e. the link is a real video/photo.
  if (read.fields.source_app === "tiktok" && read.fields.post_id && read.fields.resolved_url) {
    const oembed = await fetchTikTokOembed(read.fields.resolved_url, fetcher);
    if (oembed) return { ok: true, fields: mergeTikTokOembed(read.fields, oembed) };
  }
  return read;
}
