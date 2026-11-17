import http from "node:http";
import type { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { safeFetch } from "./safe-fetch";

let server: http.Server;
let base: string;
const allowLocal = { allowAddress: () => true };

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url!, "http://x");
    if (url.pathname.startsWith("/hop/")) {
      const n = Number(url.pathname.split("/")[2]);
      res.writeHead(302, { location: n > 0 ? `/hop/${n - 1}` : "/ok" }).end();
    } else if (url.pathname === "/ok") {
      res.end(`<title>ok</title> ua=${req.headers["user-agent"]}`);
    } else if (url.pathname === "/big") {
      res.end(Buffer.alloc(3 * 1024 * 1024, 97));
    } else if (url.pathname === "/gzip") {
      res.writeHead(200, { "content-encoding": "gzip" }).end(zlib.gzipSync("compressed body"));
    } else if (url.pathname === "/slow") {
      setTimeout(() => res.end("late"), 2000);
    } else if (url.pathname === "/to-metadata") {
      res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data" }).end();
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

describe("safeFetch", () => {
  it("blocks local and private addresses by default", async () => {
    await expect(safeFetch(`${base}/ok`)).rejects.toThrow(/blocked/);
    await expect(safeFetch("http://localhost:1/")).rejects.toThrow(/blocked|ECONNREFUSED/);
    await expect(safeFetch("http://[::1]:1/")).rejects.toThrow(/blocked/);
  });

  it("blocks non-http protocols", async () => {
    await expect(safeFetch("file:///etc/passwd")).rejects.toThrow(/protocol/);
  });

  it("follows up to 5 redirects and reports the final URL", async () => {
    const res = await safeFetch(`${base}/hop/4`, { ...allowLocal, headers: { "user-agent": "test-bot" } });
    expect(res.status).toBe(200);
    expect(res.url).toBe(`${base}/ok`);
    expect(res.redirects).toHaveLength(5);
    expect(res.body.toString()).toContain("ua=test-bot");
  });

  it("refuses a sixth redirect", async () => {
    await expect(safeFetch(`${base}/hop/5`, allowLocal)).rejects.toThrow(/more than 5 redirects/);
  });

  it("checks every redirect hop against the blocklist", async () => {
    const allowOnlyLoopback = { allowAddress: (ip: string) => ip === "127.0.0.1" };
    await expect(safeFetch(`${base}/to-metadata`, allowOnlyLoopback)).rejects.toThrow(/blocked/);
  });

  it("stops reading at the byte limit", async () => {
    const res = await safeFetch(`${base}/big`, { ...allowLocal, maxBytes: 2 * 1024 * 1024 });
    expect(res.body.length).toBe(2 * 1024 * 1024);
    expect(res.truncated).toBe(true);
  });

  it("decompresses gzip", async () => {
    const res = await safeFetch(`${base}/gzip`, allowLocal);
    expect(res.body.toString()).toBe("compressed body");
  });

  it("times out", async () => {
    await expect(safeFetch(`${base}/slow`, { ...allowLocal, timeoutMs: 300 })).rejects.toThrow();
  });
});
