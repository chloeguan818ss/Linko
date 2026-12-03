import "server-only";

import { safeFetch } from "@/lib/capture/safe-fetch";

/**
 * Turns what a member pasted into the place search box into a Text Search
 * query. People paste more than a name: an address over several lines, or a
 * Google Maps share ("Pho Ca Dao\nhttps://maps.app.goo.gl/AbC123"). Google
 * Text Search finds nothing for a URL, so links are replaced by the place
 * name they carry (short Maps links are followed to read it).
 */

const URL_RE = /https?:\/\/[^\s<>"']+/gi;
const SHORT_MAPS_HOSTS = new Set(["maps.app.goo.gl", "goo.gl"]);

function decodePart(s: string): string {
  try {
    return decodeURIComponent(s.replace(/\+/g, " ")).trim();
  } catch {
    return s.replace(/\+/g, " ").trim();
  }
}

/** Collapses whitespace and line breaks into single spaces. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function isGoogleHost(host: string): boolean {
  return /(^|\.)google\.[a-z.]+$/.test(host);
}

/**
 * The place name or search text inside a Google Maps URL, or null.
 *   /maps/place/Better+Buzz+Coffee/@32.7,-117.1,17z  -> "Better Buzz Coffee"
 *   /maps/search/tacos+north+park                    -> "tacos north park"
 *   /maps?q=Balboa+Park  or ?query=...               -> "Balboa Park"
 *   consent.google.com/...?continue=<maps url>       -> read from the continue URL
 */
export function nameFromMapsUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (host === "consent.google.com") {
    const next = url.searchParams.get("continue");
    return next ? nameFromMapsUrl(next) : null;
  }
  if (!isGoogleHost(host) && host !== "maps.google.com") return null;
  const m = url.pathname.match(/\/maps\/(?:place|search)\/([^/@]+)/);
  if (m) {
    const name = decodePart(m[1]);
    if (name && !/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(name)) return name;
  }
  for (const key of ["q", "query", "destination"]) {
    const v = url.searchParams.get(key);
    if (v && v.trim()) return oneLine(v);
  }
  return null;
}

export type ResolveShortLink = (url: string) => Promise<string | null>;

/** Follows a maps.app.goo.gl / goo.gl/maps link to the full Google Maps URL. Only those hosts are fetched. */
export const resolveShortMapsLink: ResolveShortLink = async (url) => {
  try {
    const r = await safeFetch(url, { maxBytes: 64 * 1024, timeoutMs: 5000 });
    return r.url;
  } catch {
    return null;
  }
};

function isShortMapsLink(raw: string): boolean {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    return SHORT_MAPS_HOSTS.has(host) && (host === "maps.app.goo.gl" || u.pathname.startsWith("/maps"));
  } catch {
    return false;
  }
}

/**
 * The text to search for. Text outside links wins (it is usually the name and
 * address); otherwise the name read from a Maps link. Null when nothing usable.
 */
export async function placeSearchText(pasted: string, resolve: ResolveShortLink = resolveShortMapsLink): Promise<string | null> {
  const urls = pasted.match(URL_RE) ?? [];
  const rest = oneLine(pasted.replace(URL_RE, " ").replace(/[·•|]+/g, " "));
  if (rest.length >= 2) return rest.slice(0, 300);
  for (const u of urls) {
    const direct = nameFromMapsUrl(u);
    if (direct) return direct.slice(0, 300);
    if (isShortMapsLink(u)) {
      const full = await resolve(u);
      const name = full ? nameFromMapsUrl(full) : null;
      if (name) return name.slice(0, 300);
    }
  }
  return null;
}
