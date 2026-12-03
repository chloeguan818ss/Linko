import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { processItem, type PipelineDeps } from "@/lib/capture/process-item";
import type { ReadResult } from "@/lib/capture/read-link";
import { adminClient, createSignedInUser, deleteUser } from "./local-supabase";

const fields = (over: Partial<ReadResult["fields"]> = {}): ReadResult["fields"] => ({
  source_app: "instagram",
  resolved_url: "https://www.instagram.com/p/P1/",
  post_id: "P1",
  title: null,
  caption: null,
  image_url: null,
  author_name: null,
  author_handle: null,
  ...over,
});

describe("processItem (local Supabase)", () => {
  const db = adminClient();
  let user: Awaited<ReturnType<typeof createSignedInUser>>;

  const insert = async (over: Record<string, unknown> = {}) => {
    const { data, error } = await db
      .from("saved_items")
      .insert({ user_id: user.id, source_url: "https://www.instagram.com/p/X/", source_app: "instagram", ...over })
      .select("id")
      .single();
    if (error) throw error;
    return data.id;
  };
  const get = async (id: string) => (await db.from("saved_items").select("*").eq("id", id).maybeSingle()).data;
  const deps = (read: PipelineDeps["readLink"]): PipelineDeps => ({ db, readLink: read });

  beforeAll(async () => {
    user = await createSignedInUser("process");
  });
  afterAll(async () => {
    if (user) await deleteUser(user.id);
  });

  it("marks ready and stores the fields when something was read", async () => {
    const id = await insert();
    const r = await processItem(id, deps(async () => ({ ok: true, fields: fields({ post_id: "R1", title: "Matcha", image_url: "https://img" }) })));
    expect(r).toEqual({ status: "ready", error: null });
    const row = await get(id);
    expect(row).toMatchObject({ capture_status: "ready", capture_error: null, title: "Matcha", post_id: "R1" });
  });

  it("marks needs_input with the reason when nothing was read", async () => {
    const id = await insert();
    await processItem(id, deps(async () => ({ ok: false, reason: "no preview data", fields: fields({ post_id: "N1" }) })));
    expect(await get(id)).toMatchObject({ capture_status: "needs_input", capture_error: "no preview data" });
  });

  it("marks failed with the error text on an unexpected exception", async () => {
    const id = await insert();
    await processItem(id, deps(async () => {
      throw new Error("boom");
    }));
    expect(await get(id)).toMatchObject({ capture_status: "failed", capture_error: "read_link: boom" });
  });

  it("keeps the first row when a short link turns out to be a post already saved", async () => {
    const first = await insert({ post_id: "DUP1", source_url: "https://www.tiktok.com/@a/video/1", source_app: "tiktok" });
    const second = await insert({ source_url: "https://vt.tiktok.com/short/", source_app: "tiktok" });
    const r = await processItem(second, deps(async () => ({ ok: true, fields: fields({ source_app: "tiktok", post_id: "DUP1", title: "x" }) })));
    expect(r).toEqual({ status: "duplicate", existingId: first });
    expect(await get(second)).toBeNull();
    expect(await get(first)).not.toBeNull();
  });

  it("does not read unsupported sources", async () => {
    const id = await insert({ source_app: "other", source_url: "https://example.com" });
    let called = false;
    await processItem(id, deps(async () => ((called = true), { ok: true, fields: fields() })));
    expect(called).toBe(false);
    expect(await get(id)).toMatchObject({ capture_status: "needs_input", capture_error: "unsupported source" });
  });

  it("saved_items_view shows rows stuck in processing for over 2 minutes as needs_input", async () => {
    const old = new Date(Date.now() - 3 * 60 * 1000).toISOString();
    const stuck = await insert({ updated_at: old, saved_at: old });
    const fresh = await insert();
    const { data } = await user.client
      .from("saved_items_view")
      .select("id, capture_status, effective_status, effective_error")
      .in("id", [stuck, fresh]);
    const byId = Object.fromEntries((data ?? []).map((r) => [r.id, r]));
    expect(byId[stuck]).toMatchObject({ capture_status: "processing", effective_status: "needs_input", effective_error: "timed out while reading the post" });
    expect(byId[fresh]).toMatchObject({ effective_status: "processing" });
  });
});

describe("processItem classify step (local Supabase, AI mocked)", () => {
  const db = adminClient();
  let user: Awaited<ReturnType<typeof createSignedInUser>>;
  const classification = {
    category: "learn" as const,
    subcategory: "recipe" as const,
    topic: "strawberry cake",
    places: [],
    place_name: null,
    location_hint: "Brooklyn",
    summary: "Bakery shows its strawberry cake recipe",
    search_keywords: ["strawberry cake", "cake", "recipe", "baking", "dessert"],
    needs_others: false,
    confidence: 0.9,
  };
  const readOk = async () => ({ ok: true as const, fields: fields({ post_id: crypto.randomUUID(), title: "Cake", image_url: "https://img" }) });
  const insert = async (over: Record<string, unknown> = {}) =>
    (await db.from("saved_items").insert({ user_id: user.id, source_url: "https://www.instagram.com/p/C/", source_app: "instagram", ...over }).select("id").single()).data!.id;
  const get = async (id: string) => (await db.from("saved_items").select("*").eq("id", id).single()).data!;

  beforeAll(async () => {
    user = await createSignedInUser("classify");
  });
  afterAll(async () => {
    if (user) await deleteUser(user.id);
  });

  it("writes the AI fields, ai_category equal to category, and marks ready", async () => {
    const id = await insert();
    await processItem(id, { db, readLink: readOk, classify: async () => ({ kind: "classified", classification, model: "m", usedImage: true }) });
    expect(await get(id)).toMatchObject({
      capture_status: "ready", category: "learn", ai_category: "learn", subcategory: "recipe", topic: "strawberry cake",
      summary: "Bakery shows its strawberry cake recipe", ai_confidence: 0.9, place_name: null, needs_others: false,
      location_hint: "Brooklyn", search_keywords: classification.search_keywords,
    });
  });

  it("low confidence: needs_input but keeps the AI's fields", async () => {
    const id = await insert();
    await processItem(id, { db, readLink: readOk, classify: async () => ({ kind: "classified", classification: { ...classification, confidence: 0.3 }, model: "m", usedImage: false }) });
    expect(await get(id)).toMatchObject({ capture_status: "needs_input", capture_error: "low confidence", category: "learn", ai_confidence: 0.3 });
  });

  it("nothing to read: needs_input, no AI fields", async () => {
    const id = await insert();
    await processItem(id, { db, readLink: readOk, classify: async () => ({ kind: "nothing_to_read" }) });
    expect(await get(id)).toMatchObject({ capture_status: "needs_input", capture_error: "nothing to read", category: null });
  });

  it("invalid AI output after retry: the step fails and the item is failed", async () => {
    const id = await insert();
    await processItem(id, { db, readLink: readOk, classify: async () => { throw new Error("invalid AI output after retry"); } });
    expect(await get(id)).toMatchObject({ capture_status: "failed", capture_error: "classify: invalid AI output after retry" });
  });

  it("on reprocess keeps the original ai_category and a category the member confirmed", async () => {
    const id = await insert({ category: "place", subcategory: "food", category_confirmed: true, ai_category: "place" });
    await processItem(id, { db, readLink: readOk, classify: async () => ({ kind: "classified", classification, model: "m", usedImage: true }) });
    expect(await get(id)).toMatchObject({ category: "place", subcategory: "food", ai_category: "place", topic: "strawberry cake" });
  });

  it("AI not configured: classify is skipped and the item is ready from capture", async () => {
    const id = await insert();
    await processItem(id, { db, readLink: readOk });
    expect(await get(id)).toMatchObject({ capture_status: "ready", category: null });
  });
});

describe("processItem with text the member supplied (local Supabase)", () => {
  const db = adminClient();
  let user: Awaited<ReturnType<typeof createSignedInUser>>;
  const classified = {
    kind: "classified" as const, model: "m", usedImage: false,
    classification: {
      category: "learn" as const, subcategory: "recipe" as const, topic: "chicken rice", places: [], place_name: null, location_hint: null,
      summary: "Hainanese chicken rice at home", search_keywords: ["chicken rice", "hainanese", "recipe", "rice", "chicken"],
      needs_others: false, confidence: 0.9,
    },
  };
  beforeAll(async () => {
    user = await createSignedInUser("member-text");
  });
  afterAll(async () => {
    if (user) await deleteUser(user.id);
  });

  it("a pasted caption is classified even when the link still cannot be read, and is not overwritten", async () => {
    const id = (await db.from("saved_items").insert({ user_id: user.id, source_url: "https://www.tiktok.com/@a/video/9", source_app: "tiktok", capture_status: "needs_input", caption: "Hainanese chicken rice recipe" }).select("id").single()).data!.id;
    const classify = vi.fn(async () => classified);
    await processItem(id, { db, readLink: async () => ({ ok: false, reason: "no preview data", fields: fields({ source_app: "tiktok", post_id: "9" }) }), classify });
    expect(classify).toHaveBeenCalledWith(expect.objectContaining({ caption: "Hainanese chicken rice recipe" }));
    const row = (await db.from("saved_items").select("*").eq("id", id).single()).data!;
    expect(row).toMatchObject({ capture_status: "ready", caption: "Hainanese chicken rice recipe", category: "learn" });
  });

  it("an unsupported link with a pasted description is classified", async () => {
    const id = (await db.from("saved_items").insert({ user_id: user.id, source_url: "https://example.com/x", source_app: "other", capture_status: "needs_input", caption: "Chicken rice recipe from my aunt" }).select("id").single()).data!.id;
    await processItem(id, { db, readLink: async () => { throw new Error("should not read"); }, classify: async () => classified });
    expect((await db.from("saved_items").select("capture_status, category").eq("id", id).single()).data).toEqual({ capture_status: "ready", category: "learn" });
  });
});

describe("processItem ready_at (local Supabase)", () => {
  const db = adminClient();
  let user: Awaited<ReturnType<typeof createSignedInUser>>;
  beforeAll(async () => {
    user = await createSignedInUser("ready-at");
  });
  afterAll(async () => {
    if (user) await deleteUser(user.id);
  });

  it("is set the first time a save becomes ready and kept on reprocess; not set when it needs input", async () => {
    const read = async () => ({ ok: true as const, fields: fields({ post_id: crypto.randomUUID(), title: "Ready" }) });
    const id = (await db.from("saved_items").insert({ user_id: user.id, source_url: "https://www.instagram.com/p/R/", source_app: "instagram" }).select("id").single()).data!.id;
    await processItem(id, { db, readLink: read });
    const first = (await db.from("saved_items").select("ready_at").eq("id", id).single()).data!.ready_at;
    expect(first).not.toBeNull();
    await processItem(id, { db, readLink: read });
    expect((await db.from("saved_items").select("ready_at").eq("id", id).single()).data!.ready_at).toBe(first);

    const stuck = (await db.from("saved_items").insert({ user_id: user.id, source_url: "https://www.instagram.com/p/S/", source_app: "instagram" }).select("id").single()).data!.id;
    await processItem(stuck, { db, readLink: async () => ({ ok: false, reason: "no preview data", fields: fields({ post_id: crypto.randomUUID() }) }) });
    expect((await db.from("saved_items").select("ready_at, capture_status").eq("id", stuck).single()).data).toEqual({ ready_at: null, capture_status: "needs_input" });
  });
});

describe("processItem never leaves a row in processing (local Supabase)", () => {
  const db = adminClient();
  let user: Awaited<ReturnType<typeof createSignedInUser>>;
  beforeAll(async () => {
    user = await createSignedInUser("deadline");
  });
  afterAll(async () => {
    if (user) await deleteUser(user.id);
  });

  it("a step that hangs past the deadline marks the item failed with the step name", async () => {
    const id = (await db.from("saved_items").insert({ user_id: user.id, source_url: "https://www.instagram.com/p/H/", source_app: "instagram" }).select("id").single()).data!.id;
    const r = await processItem(id, { db, deadlineMs: 300, readLink: () => new Promise(() => {}) });
    expect(r).toEqual({ status: "failed", error: "read_link: timed out after 0 s" });
    expect((await db.from("saved_items").select("capture_status, capture_error").eq("id", id).single()).data).toEqual({
      capture_status: "failed",
      capture_error: "read_link: timed out after 0 s",
    });
  });
});
