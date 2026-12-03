import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClassifyInput, ClassifyResult } from "@/lib/ai/classify";
import type { ExtractedPlace } from "@/lib/ai/schema";
import type { Database } from "@/lib/database.types";
import type { FindPlaceInput, PlaceCandidate, PlacesOutcome } from "@/lib/places";
import { readLink, type ReadResult } from "./read-link";
import { isSupportedApp, type SourceApp } from "./url";

type Row = Database["public"]["Tables"]["saved_items"]["Row"];
type Patch = Database["public"]["Tables"]["saved_items"]["Update"];
type Db = SupabaseClient<Database>;

export type PipelineDeps = {
  db: Db;
  /** Whole-pipeline time limit; a step still running then fails the item. Default 45 s (route maxDuration is 60 s). */
  deadlineMs?: number;
  readLink: (url: string) => Promise<ReadResult>;
  /** Omitted when the AI is not configured: the classify step is skipped. */
  classify?: (input: ClassifyInput) => Promise<ClassifyResult>;
  /** Omitted when Google Places is not configured: the locate step is skipped. */
  findPlace?: (input: FindPlaceInput) => Promise<PlacesOutcome<PlaceCandidate[]>>;
};

/** Shared state passed through the steps. A step may stop the pipeline with a status. */
export type PipelineContext = {
  item: Row;
  patch: Patch;
  stop: { status: "needs_input" | "failed"; error: string } | null;
};

export type PipelineStep = {
  name: string;
  run: (ctx: PipelineContext, deps: PipelineDeps) => Promise<void>;
};

/** True when the item already has text to work with (e.g. a caption the member pasted). */
function hasText(item: { title?: string | null; caption?: string | null }): boolean {
  return Boolean(item.title?.trim() || item.caption?.trim());
}

/**
 * Step 1: resolve and read the link (og: preview tags). A read never replaces
 * text the item already has with nothing. When the link cannot be read (or is
 * not Instagram/TikTok) but the member supplied text ("Try again" on a
 * needs-input save), the pipeline continues to classify that text.
 */
export const readLinkStep: PipelineStep = {
  name: "read_link",
  async run(ctx, deps) {
    if (!isSupportedApp((ctx.item.source_app ?? "other") as SourceApp)) {
      if (!hasText(ctx.item)) ctx.stop = { status: "needs_input", error: "unsupported source" };
      return;
    }
    const result = await deps.readLink(ctx.item.source_url);
    const f = result.fields;
    const item = ctx.item;
    Object.assign(ctx.patch, {
      source_app: f.source_app,
      resolved_url: f.resolved_url ?? item.resolved_url,
      post_id: f.post_id ?? item.post_id,
      title: f.title ?? item.title,
      caption: f.caption ?? item.caption,
      image_url: f.image_url ?? item.image_url,
      author_name: f.author_name ?? item.author_name,
      author_handle: f.author_handle ?? item.author_handle,
    });
    if (!result.ok && !hasText({ ...item, ...ctx.patch })) ctx.stop = { status: "needs_input", error: result.reason };
  },
};

export const LOW_CONFIDENCE = 0.4;

/**
 * Step 2: sort the post with the AI. Writes category (unless the member already
 * confirmed one), ai_category (only the first time: the AI's original answer),
 * subcategory, topic, summary, search_keywords, ai_confidence, needs_others
 * and location_hint, and the post's places and activities (item_places, see
 * savePlaces). saved_items.place_name is a copy of the first place, kept by a
 * database trigger.
 */
export const classifyStep: PipelineStep = {
  name: "classify",
  async run(ctx, deps) {
    if (!deps.classify) {
      console.info(JSON.stringify({ event: "classify_skipped", id: ctx.item.id, reason: "AI not configured" }));
      return;
    }
    const item = { ...ctx.item, ...ctx.patch };
    const result = await deps.classify({
      source_app: item.source_app ?? null,
      title: item.title ?? null,
      caption: item.caption ?? null,
      author_name: item.author_name ?? null,
      user_note: item.user_note ?? null,
      image_url: item.image_url ?? null,
    });
    if (result.kind === "nothing_to_read") {
      ctx.stop = { status: "needs_input", error: "nothing to read" };
      return;
    }
    const c = result.classification;
    Object.assign(ctx.patch, {
      ...(ctx.item.category_confirmed ? {} : { category: c.category, subcategory: c.subcategory }),
      ai_category: ctx.item.ai_category ?? c.category,
      topic: c.topic,
      summary: c.summary,
      search_keywords: c.search_keywords,
      ai_confidence: c.confidence,
      needs_others: c.needs_others,
      location_hint: c.location_hint,
    });
    await savePlaces(deps.db, ctx.item.id, c.places);
    if (c.confidence < LOW_CONFIDENCE) ctx.stop = { status: "needs_input", error: "low confidence" };
  },
};

const placeKey = (name: string) => name.trim().toLowerCase();

/**
 * Writes the AI's places for a save. Places the member added or confirmed are
 * kept as they are; the AI's earlier unconfirmed places are replaced by this
 * answer. A new place with the same name as a kept one is not added twice.
 */
export async function savePlaces(db: Db, itemId: string, places: ExtractedPlace[]) {
  const { data: existing, error } = await db
    .from("item_places")
    .select("id, name, position, added_by, location_confirmed")
    .eq("saved_item_id", itemId);
  if (error) throw new Error(`load places: ${error.message}`);
  const kept = (existing ?? []).filter((p) => p.added_by === "member" || p.location_confirmed);
  const replaced = (existing ?? []).filter((p) => !kept.includes(p)).map((p) => p.id);
  if (replaced.length) {
    const del = await db.from("item_places").delete().in("id", replaced);
    if (del.error) throw new Error(`replace places: ${del.error.message}`);
  }
  const keptNames = new Set(kept.map((p) => placeKey(p.name)));
  const fresh = places.filter((p) => !keptNames.has(placeKey(p.name)));
  if (fresh.length === 0) return;
  const { data: owner } = await db.from("saved_items").select("user_id").eq("id", itemId).single();
  // Kept places go first only if the member confirmed them; otherwise the post's order wins.
  let position = kept.length ? Math.max(...kept.map((p) => p.position)) + 1 : 0;
  const ins = await db.from("item_places").insert(
    fresh.map((p) => ({
      saved_item_id: itemId,
      user_id: owner!.user_id,
      position: position++,
      name: p.name,
      activity: p.activity,
      when_text: p.when,
      location_hint: p.location_hint,
      added_by: "ai",
    })),
  );
  if (ins.error) throw new Error(`save places: ${ins.error.message}`);
}

/**
 * Step 3: find each place on Google. Runs only for category "place", for the
 * save's places that have no Google match yet and were never looked up (never
 * over a location the member confirmed). Stores each top candidate's
 * google_place_id and coordinates (location_confirmed stays false until the
 * member confirms). No candidate, the daily cap or a Places error never fails
 * the item: that place stays without a location ("Needs a location").
 */
export const locateStep: PipelineStep = {
  name: "locate",
  async run(ctx, deps) {
    const item = { ...ctx.item, ...ctx.patch };
    if (item.category !== "place") return;
    const { data: places, error } = await deps.db
      .from("item_places")
      .select("id, name, location_hint")
      .eq("saved_item_id", ctx.item.id)
      .is("google_place_id", null)
      .is("place_lookup_at", null)
      .eq("location_confirmed", false)
      .order("position");
    if (error) throw new Error(`load places: ${error.message}`);
    if (!places?.length) return;
    if (!deps.findPlace) {
      console.info(JSON.stringify({ event: "locate_skipped", id: ctx.item.id, reason: "Places not configured" }));
      return;
    }
    const findPlace = deps.findPlace;
    await Promise.all(
      places.map(async (p) => {
        const r = await findPlace({ place_name: p.name, location_hint: p.location_hint ?? item.location_hint ?? null, author_name: item.author_name ?? null });
        if (r.status === "capped" || r.status === "not_configured") {
          // place_lookup_at stays null, so the daily job tries again tomorrow.
          console.info(JSON.stringify({ event: "locate_skipped", id: ctx.item.id, place: p.id, reason: r.status }));
          return;
        }
        const now = new Date().toISOString();
        if (r.status === "error") console.info(JSON.stringify({ event: "locate_failed", id: ctx.item.id, place: p.id, error: r.error }));
        const top = r.status === "ok" ? r.value[0] : undefined;
        const upd = await deps.db
          .from("item_places")
          .update(
            top
              ? { google_place_id: top.google_place_id, latitude: top.latitude, longitude: top.longitude, place_fetched_at: top.latitude !== null ? now : null, place_lookup_at: now }
              : { place_lookup_at: now },
          )
          .eq("id", p.id);
        if (upd.error) throw new Error(`save place location: ${upd.error.message}`);
      }),
    );
  },
};

/** The steps, in order. A step that sets ctx.stop ends the run (its patch is still saved). */
export const PIPELINE: PipelineStep[] = [readLinkStep, classifyStep, locateStep];

export type ProcessResult =
  | { status: "ready" | "needs_input" | "failed"; error: string | null }
  | { status: "duplicate"; existingId: string }
  | { status: "not_found" };

/** Final rule: ready when a title, caption or image was read; else needs_input. */
function finalStatus(ctx: PipelineContext): { status: "ready" | "needs_input" | "failed"; error: string | null } {
  if (ctx.stop) return ctx.stop;
  const merged = { ...ctx.item, ...ctx.patch };
  if (merged.title || merged.caption || merged.image_url) return { status: "ready", error: null };
  return { status: "needs_input", error: "no preview data" };
}

export const PIPELINE_DEADLINE_MS = 45_000;

class StepTimeout extends Error {}

function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new StepTimeout(`timed out after ${Math.round(ms / 1000)} s`)), Math.max(0, ms));
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Runs the pipeline for one saved item and writes the result. Never throws and
 * never leaves the row in "processing": an exception or the deadline marks the
 * item failed with the step name and error text.
 */
export async function processItem(
  id: string,
  deps: PipelineDeps,
  steps: PipelineStep[] = PIPELINE,
): Promise<ProcessResult> {
  const started = Date.now();
  const deadline = started + (deps.deadlineMs ?? PIPELINE_DEADLINE_MS);
  let loaded = await deps.db.from("saved_items").select("*").eq("id", id).maybeSingle();
  if (loaded.error) loaded = await deps.db.from("saved_items").select("*").eq("id", id).maybeSingle(); // one retry
  const item = loaded.data;
  if (loaded.error) {
    await markFailed(deps.db, id, `load: ${loaded.error.message}`);
    return { status: "failed", error: loaded.error.message };
  }
  if (!item) return { status: "not_found" };

  const ctx: PipelineContext = { item, patch: {}, stop: null };
  let result: { status: "ready" | "needs_input" | "failed"; error: string | null };
  let failedStep: string | null = null;
  try {
    for (const step of steps) {
      failedStep = step.name;
      await withDeadline(step.run(ctx, deps), deadline - Date.now());
      if (ctx.stop) break;
    }
    failedStep = null;
    result = finalStatus(ctx);
  } catch (e) {
    result = { status: "failed", error: `${failedStep ?? "pipeline"}: ${(e as Error).message}`.slice(0, 500) };
  }

  const { error: writeError } = await deps.db
    .from("saved_items")
    .update({
      ...ctx.patch,
      capture_status: result.status,
      capture_error: result.error,
      // First time the save becomes ready (speed metric); a later reprocess keeps it.
      ...(result.status === "ready" && !item.ready_at ? { ready_at: new Date().toISOString() } : {}),
    })
    .eq("id", id);

  if (writeError?.code === "23505") {
    // Same post already saved by this user (found only after following a short link):
    // keep the existing row, drop this one.
    const postId = ctx.patch.post_id ?? item.post_id;
    const { data: existing } = await deps.db
      .from("saved_items")
      .select("id")
      .eq("user_id", item.user_id)
      .eq("source_app", ctx.patch.source_app ?? item.source_app ?? "other")
      .eq("post_id", postId ?? "")
      .neq("id", id)
      .maybeSingle();
    await deps.db.from("saved_items").delete().eq("id", id);
    log({ id, status: "duplicate", ms: Date.now() - started });
    return existing ? { status: "duplicate", existingId: existing.id } : { status: "not_found" };
  }
  if (writeError) {
    await deps.db
      .from("saved_items")
      .update({ capture_status: "failed", capture_error: `write: ${writeError.message}`.slice(0, 500) })
      .eq("id", id);
    log({ id, status: "failed", ms: Date.now() - started });
    return { status: "failed", error: writeError.message };
  }
  log({ id, status: result.status, app: ctx.patch.source_app ?? item.source_app, ms: Date.now() - started });
  return result;
}

/** Last resort: never leave a row in processing. Errors only, no post content. */
export async function markFailed(db: Db, id: string, error: string) {
  await db
    .from("saved_items")
    .update({ capture_status: "failed", capture_error: error.slice(0, 500) })
    .eq("id", id)
    .eq("capture_status", "processing");
}

/** One line per processed item. Ids and status only, never post content or codes. */
function log(fields: Record<string, unknown>) {
  console.info(JSON.stringify({ event: "process_item", ...fields }));
}

export function defaultReadLink(url: string) {
  return readLink(url);
}
