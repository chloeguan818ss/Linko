import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClassifyInput, ClassifyResult } from "@/lib/ai/classify";
import type { Database } from "@/lib/database.types";
import { readLink, type ReadResult } from "./read-link";
import { isSupportedApp, type SourceApp } from "./url";

type Row = Database["public"]["Tables"]["saved_items"]["Row"];
type Patch = Database["public"]["Tables"]["saved_items"]["Update"];
type Db = SupabaseClient<Database>;

export type PipelineDeps = {
  db: Db;
  readLink: (url: string) => Promise<ReadResult>;
  /** Omitted when the AI is not configured: the classify step is skipped. */
  classify?: (input: ClassifyInput) => Promise<ClassifyResult>;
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

/** Step 1: resolve and read the link (og: preview tags). */
export const readLinkStep: PipelineStep = {
  name: "read_link",
  async run(ctx, deps) {
    if (!isSupportedApp((ctx.item.source_app ?? "other") as SourceApp)) {
      ctx.stop = { status: "needs_input", error: "unsupported source" };
      return;
    }
    const result = await deps.readLink(ctx.item.source_url);
    const f = result.fields;
    Object.assign(ctx.patch, {
      source_app: f.source_app,
      resolved_url: f.resolved_url,
      post_id: f.post_id ?? ctx.item.post_id,
      title: f.title,
      caption: f.caption,
      image_url: f.image_url,
      author_name: f.author_name,
      author_handle: f.author_handle,
    });
    if (!result.ok) ctx.stop = { status: "needs_input", error: result.reason };
  },
};

export const LOW_CONFIDENCE = 0.4;

/**
 * Step 2: sort the post with the AI. Writes category (unless the member already
 * confirmed one), ai_category (only the first time: the AI's original answer),
 * subcategory, topic, summary, search_keywords, ai_confidence, place_name,
 * needs_others and location_hint (for the place lookup step).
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
      ...(ctx.item.location_confirmed ? {} : { place_name: c.place_name }),
      needs_others: c.needs_others,
      location_hint: c.location_hint,
    });
    if (c.confidence < LOW_CONFIDENCE) ctx.stop = { status: "needs_input", error: "low confidence" };
  },
};

/**
 * The steps, in order. A step that sets ctx.stop ends the run (its patch is still saved).
 *   - prompt 6: place lookup goes after classify
 */
export const PIPELINE: PipelineStep[] = [readLinkStep, classifyStep];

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

/**
 * Runs the pipeline for one saved item and writes the result. Never throws:
 * an unexpected exception marks the item failed with the error text.
 */
export async function processItem(
  id: string,
  deps: PipelineDeps,
  steps: PipelineStep[] = PIPELINE,
): Promise<ProcessResult> {
  const started = Date.now();
  const { data: item, error: loadError } = await deps.db.from("saved_items").select("*").eq("id", id).maybeSingle();
  if (loadError || !item) return { status: "not_found" };

  const ctx: PipelineContext = { item, patch: {}, stop: null };
  let result: { status: "ready" | "needs_input" | "failed"; error: string | null };
  let failedStep: string | null = null;
  try {
    for (const step of steps) {
      failedStep = step.name;
      await step.run(ctx, deps);
      if (ctx.stop) break;
    }
    failedStep = null;
    result = finalStatus(ctx);
  } catch (e) {
    result = { status: "failed", error: `${failedStep ?? "pipeline"}: ${(e as Error).message}`.slice(0, 500) };
  }

  const { error: writeError } = await deps.db
    .from("saved_items")
    .update({ ...ctx.patch, capture_status: result.status, capture_error: result.error })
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

/** One line per processed item. Ids and status only, never post content or codes. */
function log(fields: Record<string, unknown>) {
  console.info(JSON.stringify({ event: "process_item", ...fields }));
}

export function defaultReadLink(url: string) {
  return readLink(url);
}
