import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import zlib from "node:zlib";
import { isBlockedAddress } from "./ip";

export type SafeFetchOptions = {
  headers?: Record<string, string>;
  maxRedirects?: number; // default 5
  maxBytes?: number; // default 2 MB; reading stops there and `truncated` is set
  timeoutMs?: number; // default 8 s for the whole request, redirects included
  /** Tests only: allow local addresses (for a local test server). */
  allowAddress?: (ip: string) => boolean;
};

export type SafeFetchResult = {
  url: string; // final URL after redirects
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  truncated: boolean;
  redirects: string[];
};

export class FetchBlockedError extends Error {}

export const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

/**
 * GET with SSRF protection. Every hop (redirects included) is checked: http(s)
 * only, and the host must not resolve to a private or local address. The check
 * happens inside the socket's DNS lookup, so the address that is checked is the
 * address that is connected to. Does not use HTTP(S)_PROXY on purpose.
 */
export async function safeFetch(rawUrl: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const maxRedirects = opts.maxRedirects ?? 5;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeoutMs = opts.timeoutMs ?? 8000;
  const allowed = (ip: string) => (opts.allowAddress ? opts.allowAddress(ip) : !isBlockedAddress(ip));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`timed out after ${timeoutMs} ms`)), timeoutMs);
  const redirects: string[] = [];
  try {
    let url = new URL(rawUrl);
    for (let hop = 0; ; hop++) {
      const res = await requestOnce(url, opts.headers ?? {}, maxBytes, allowed, controller.signal);
      const location = res.headers.location;
      if (res.status >= 300 && res.status < 400 && location) {
        if (hop >= maxRedirects) throw new FetchBlockedError(`more than ${maxRedirects} redirects`);
        url = new URL(location, url);
        redirects.push(url.toString());
        continue;
      }
      return { ...res, url: url.toString(), redirects };
    }
  } finally {
    clearTimeout(timer);
  }
}

function guardedLookup(allowed: (ip: string) => boolean): LookupFunction {
  return (hostname, options, callback) => {
    dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err, "", 0);
      const list = addresses as unknown as { address: string; family: number }[];
      const bad = list.find((a) => !allowed(a.address));
      if (bad || list.length === 0) {
        return callback(new FetchBlockedError(`blocked address for ${hostname}`), "", 0);
      }
      if ((options as { all?: boolean }).all) {
        (callback as unknown as (e: null, a: typeof list) => void)(null, list);
      } else {
        callback(null, list[0].address, list[0].family);
      }
    });
  };
}

function requestOnce(
  url: URL,
  headers: Record<string, string>,
  maxBytes: number,
  allowed: (ip: string) => boolean,
  signal: AbortSignal,
): Promise<Omit<SafeFetchResult, "url" | "redirects">> {
  return new Promise((resolve, reject) => {
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return reject(new FetchBlockedError(`protocol not allowed: ${url.protocol}`));
    }
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(hostname) && !allowed(hostname)) {
      return reject(new FetchBlockedError(`blocked address ${hostname}`));
    }
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method: "GET",
        headers: { "accept-encoding": "gzip, deflate, br", ...headers },
        lookup: guardedLookup(allowed),
        signal,
        agent: false,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({ status, headers: res.headers, body: Buffer.alloc(0), truncated: false });
        }
        const encoding = String(res.headers["content-encoding"] ?? "").toLowerCase();
        const stream =
          encoding === "gzip"
            ? res.pipe(zlib.createGunzip())
            : encoding === "deflate"
              ? res.pipe(zlib.createInflate())
              : encoding === "br"
                ? res.pipe(zlib.createBrotliDecompress())
                : res;
        const chunks: Buffer[] = [];
        let size = 0;
        let done = false;
        const finish = (truncated: boolean) => {
          if (done) return;
          done = true;
          resolve({ status, headers: res.headers, body: Buffer.concat(chunks).subarray(0, maxBytes), truncated });
        };
        stream.on("data", (chunk: Buffer) => {
          size += chunk.length;
          chunks.push(chunk);
          if (size >= maxBytes) {
            finish(size > maxBytes || res.readableLength > 0 || !res.complete);
            res.destroy();
          }
        });
        stream.on("end", () => finish(false));
        stream.on("error", (e) => (done ? undefined : ((done = true), reject(e))));
      },
    );
    req.on("error", reject);
    req.end();
  });
}
