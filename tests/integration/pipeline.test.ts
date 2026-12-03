/**
 * Full pipeline: POST /api/capture with a valid code -> read link -> classify ->
 * locate -> row ready. Only the edges are mocked: the link fetch (safeFetch),
 * the Claude API (@anthropic-ai/sdk) and Google Places (fetch to places.googleapis.com).
 * Everything else is real: the route, code lookup, invite check, dedupe,
 * processItem, the Places daily cap and the database (local Supabase).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { generateCaptureCode, hashCaptureCode, normalizeCaptureCode } from "@/lib/capture-code";
import { adminClient, createSignedInUser, deleteUser, localSupabase } from "./local-supabase";

// next/server after(): collect the background work so the test can await it.
const pending: (() => unknown)[] = [];
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (fn: () => unknown) => pending.push(fn),
}));
async function runAfterWork() {
  while (pending.length) await pending.shift()!();
}

// Link fetch (post pages and cover images).
const fixture = (name: string) => readFileSync(path.join(process.cwd(), "tests/fixtures", name));
vi.mock("@/lib/capture/safe-fetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/capture/safe-fetch")>()),
  safeFetch: vi.fn(async (url: string) => {
    const page = (body: Buffer, finalUrl = url) => ({ url: finalUrl, status: 200, headers: { "content-type": "text/html" }, body, truncated: false, redirects: [] });
    if (url.includes("UNREADABLE")) return page(fixture("no-og-title.html"));
    if (url.startsWith("https://scontent.cdninstagram.com/")) {
      return { url, status: 200, headers: { "content-type": "image/jpeg" }, body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]), truncated: false, redirects: [] };
    }
    const html = fixture("instagram-reel.html").toString().replaceAll("DfNFwgZqNn3", new URL(url).pathname.split("/")[2]);
    return page(Buffer.from(html));
  }),
}));

// Claude API.
const ai = { mode: "ok" as "ok" | "error" };
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {
    status: number;
    constructor(status: number) {
      super(`API error ${status}`);
      this.status = status;
    }
  }
  class Anthropic {
    static APIError = APIError;
    messages = {
      parse: vi.fn(async () => {
        if (ai.mode === "error") throw new APIError(529);
        return {
          model: "test-model",
          stop_reason: "end_turn",
          usage: { input_tokens: 900, output_tokens: 120, cache_read_input_tokens: 0 },
          parsed_output: {
            category: "place", subcategory: "cafe", topic: "matcha latte", places: [{ name: "Hidden Cafe", activity: null, when: null, location_hint: null }], place_name: "Hidden Cafe", location_hint: "Sawtelle, Los Angeles",
            summary: "Hidden Sawtelle cafe with a standout matcha latte",
            search_keywords: ["matcha", "matcha latte", "cafe", "sawtelle", "los angeles"], needs_others: false, confidence: 0.92,
          },
        };
      }),
    };
  }
  return { default: Anthropic, APIError };
});

// Google Places (other fetches, e.g. to Supabase, go through).
const places = { mode: "ok" as "ok" | "error" };
const realFetch = globalThis.fetch;
vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith("https://places.googleapis.com/")) return realFetch(input, init);
  if (places.mode === "error") return new Response(JSON.stringify({ error: { code: 500 } }), { status: 500 });
  return new Response(
    JSON.stringify({ places: [{ id: "ChIJhiddencafe0001", displayName: { text: "Hidden Cafe" }, formattedAddress: "1 Sawtelle Blvd", location: { latitude: 34.03, longitude: -118.44 } }] }),
    { status: 200 },
  );
});

describe("full pipeline: POST /api/capture (local Supabase; link, Claude and Places mocked)", () => {
  const db = adminClient();
  const pepper = `pepper-${crypto.randomUUID()}`;
  let user: Awaited<ReturnType<typeof createSignedInUser>>;
  let code: string;
  let POST: (r: Request) => Promise<Response>;
  const saved: Record<string, string | undefined> = {};

  const capture = async (link: string) => {
    const res = await POST(new Request("http://localhost/api/capture", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ link, code, note: "try this" }) }));
    const body = await res.json();
    await runAfterWork();
    return { status: res.status, body };
  };
  const row = async (id: string) => (await db.from("saved_items").select("*").eq("id", id).single()).data!;

  beforeAll(async () => {
    const s = localSupabase();
    for (const [k, v] of Object.entries({
      NEXT_PUBLIC_SUPABASE_URL: s.API_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY: s.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: s.SERVICE_ROLE_KEY,
      CAPTURE_CODE_PEPPER: pepper, ANTHROPIC_API_KEY: "test-key", AI_MODEL: "test-model", GOOGLE_PLACES_API_KEY: "test-key", ALLOWED_EMAILS: "@linko.test",
    })) {
      saved[k] = process.env[k];
      process.env[k] = v;
    }
    user = await createSignedInUser("pipeline");
    code = generateCaptureCode();
    await db.from("profiles").update({ capture_code_hash: hashCaptureCode(normalizeCaptureCode(code), pepper) }).eq("id", user.id);
    ({ POST } = await import("@/app/api/capture/route"));
  });

  afterAll(async () => {
    if (user) await deleteUser(user.id);
    for (const [k, v] of Object.entries(saved)) (v === undefined ? delete process.env[k] : (process.env[k] = v));
  });

  beforeEach(() => {
    ai.mode = "ok";
    places.mode = "ok";
  });

  it("a valid share ends ready with category, summary, keywords and a place id; the same share twice is one row", async () => {
    const link = "Look at this https://www.instagram.com/reel/PipeOk00001/?igsh=abc";
    const first = await capture(link);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ ok: true, message: "Saved to Linko" });

    const r = await row(first.body.id);
    expect(r).toMatchObject({
      capture_status: "ready", capture_error: null, source_app: "instagram", post_id: "PipeOk00001",
      resolved_url: "https://www.instagram.com/reel/PipeOk00001/", user_note: "try this",
      category: "place", ai_category: "place", subcategory: "cafe", summary: "Hidden Sawtelle cafe with a standout matcha latte",
      google_place_id: "ChIJhiddencafe0001", latitude: 34.03, location_confirmed: false,
    });
    expect(r.search_keywords!.length).toBeGreaterThanOrEqual(5);
    expect(r.ready_at).not.toBeNull();

    const second = await capture(link);
    expect(second.body).toMatchObject({ ok: true, id: first.body.id, duplicate: true, message: "Already in Linko" });
    const { count } = await db.from("saved_items").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("post_id", "PipeOk00001");
    expect(count).toBe(1);
  });

  it('an older Shortcut that sends "notes" instead of "note" keeps its note (as legacy/test_server.py did)', async () => {
    const res = await POST(new Request("http://localhost/api/capture", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ link: "https://www.instagram.com/p/PipeNotes01/", code, notes: "from an old Shortcut" }) }));
    const body = await res.json();
    await runAfterWork();
    expect((await row(body.id)).user_note).toBe("from an old Shortcut");
  });

  it("unreadable link -> needs_input", async () => {
    const { body } = await capture("https://www.instagram.com/p/UNREADABLE1/");
    expect(await row(body.id)).toMatchObject({ capture_status: "needs_input", capture_error: "no preview data", category: null });
  });

  it("Claude API error -> failed with an error", async () => {
    ai.mode = "error";
    const { body } = await capture("https://www.instagram.com/p/PipeAiErr01/");
    const r = await row(body.id);
    expect(r.capture_status).toBe("failed");
    expect(r.capture_error).toMatch(/^classify: /);
    expect(r.ready_at).toBeNull();
  });

  it("Places error -> ready without a location", async () => {
    places.mode = "error";
    const { body } = await capture("https://www.instagram.com/p/PipePlErr01/");
    expect(await row(body.id)).toMatchObject({ capture_status: "ready", category: "place", google_place_id: null, latitude: null, longitude: null });
  });

  it("an uninvited member's code is refused", async () => {
    process.env.ALLOWED_EMAILS = "someone-else@example.com";
    const { status, body } = await capture("https://www.instagram.com/p/PipeNoInv01/");
    process.env.ALLOWED_EMAILS = "@linko.test";
    expect(status).toBe(403);
    expect(body.ok).toBe(false);
  });
});
