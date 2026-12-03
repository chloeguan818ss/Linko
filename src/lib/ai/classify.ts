import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { safeFetch } from "@/lib/capture/safe-fetch";
import { buildSystemPrompt, loadCategoryRules } from "./prompt";
import { ClassificationOutputFormat, ClassificationSchema, withPlaceName, type Classification } from "./schema";
import { fitSubcategory, isValidPair } from "@/lib/taxonomy";

export type ClassifyInput = {
  source_app: string | null;
  title: string | null;
  caption: string | null;
  author_name: string | null;
  user_note: string | null;
  image_url: string | null;
};

export type CoverImage = { mediaType: "image/jpeg" | "image/png" | "image/gif" | "image/webp"; data: string };

export type ClassifyResult =
  | { kind: "classified"; classification: Classification; model: string; usedImage: boolean }
  /** No title, no caption and no usable image: the AI is not called. */
  | { kind: "nothing_to_read" };

export class ClassifyError extends Error {}

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;

/** Fetches the cover image (same SSRF guard as capture). Null if it cannot be used. */
export async function fetchCoverImage(url: string | null): Promise<CoverImage | null> {
  if (!url) return null;
  try {
    const res = await safeFetch(url, { maxBytes: MAX_IMAGE_BYTES, timeoutMs: 8000 });
    if (res.status !== 200 || res.truncated || res.body.length === 0) return null;
    const type = String(res.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    const mediaType = (IMAGE_TYPES as readonly string[]).includes(type) ? (type as CoverImage["mediaType"]) : null;
    return mediaType ? { mediaType, data: res.body.toString("base64") } : null;
  } catch {
    return null;
  }
}

export type ClassifyDeps = {
  client?: Pick<Anthropic, "messages">;
  model?: string;
  fetchImage?: (url: string | null) => Promise<CoverImage | null>;
  log?: (fields: Record<string, unknown>) => void;
};

function postText(input: ClassifyInput): string {
  const line = (label: string, v: string | null) => `${label}: ${v && v.trim() ? v.trim() : "(none)"}`;
  return [
    "<post>",
    line("app", input.source_app),
    line("title", input.title),
    line("caption", input.caption),
    line("author", input.author_name),
    line("note from the person who saved it", input.user_note),
    "</post>",
  ].join("\n");
}

const defaultLog = (fields: Record<string, unknown>) => console.info(JSON.stringify({ event: "ai_classify", ...fields }));

/**
 * Sorts one saved post with the Claude API. Structured output (zod schema),
 * validated again with zod; one retry on invalid output, then ClassifyError.
 * Logs model, latency and token usage only (no post content).
 */
export async function classifyItem(input: ClassifyInput, deps: ClassifyDeps = {}): Promise<ClassifyResult> {
  const model = deps.model ?? process.env.AI_MODEL;
  if (!model) throw new ClassifyError("AI_MODEL is not set");
  const log = deps.log ?? defaultLog;

  const image = await (deps.fetchImage ?? fetchCoverImage)(input.image_url);
  const hasText = Boolean(input.title?.trim() || input.caption?.trim());
  if (!hasText && !image) return { kind: "nothing_to_read" };

  // 15 s per request and one SDK retry: two attempts still fit the pipeline's 45 s deadline.
  const client = deps.client ?? new Anthropic({ timeout: 15_000, maxRetries: 1 });
  const { rules, examples, categories } = loadCategoryRules();
  const content: Anthropic.ContentBlockParam[] = [];
  if (image) content.push({ type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } });
  content.push({ type: "text", text: `${postText(input)}\n\nSort this saved post.` });

  let lastProblem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = Date.now();
    let response: Awaited<ReturnType<Anthropic["messages"]["parse"]>> | null = null;
    try {
      // No temperature: current models reject sampling parameters. Thinking stays on
      // (it cannot be disabled on current Opus); low effort keeps it short.
      response = await client.messages.parse({
        model,
        max_tokens: 4096,
        system: [{ type: "text", text: buildSystemPrompt(rules, examples, categories), cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content }],
        output_config: { effort: "low", format: zodOutputFormat(ClassificationOutputFormat) },
      });
    } catch (e) {
      if (e instanceof Anthropic.APIError) {
        log({ model, attempt, latency_ms: Date.now() - started, ok: false, error: `api ${e.status}` });
        throw new ClassifyError(`Claude API error ${e.status ?? ""}`.trim());
      }
      lastProblem = `could not parse output: ${(e as Error).message}`.slice(0, 200);
      log({ model, attempt, latency_ms: Date.now() - started, ok: false, error: "parse" });
      continue;
    }

    const usage = response.usage;
    const base = {
      model: response.model,
      attempt,
      latency_ms: Date.now() - started,
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
      cache_read_input_tokens: usage.cache_read_input_tokens ?? 0,
      stop_reason: response.stop_reason,
      used_image: Boolean(image),
    };

    if (response.stop_reason === "refusal") {
      log({ ...base, ok: false, error: "refusal" });
      throw new ClassifyError("AI declined to classify this post");
    }
    const checked = ClassificationSchema.safeParse(response.parsed_output);
    if (checked.success) {
      const c = withPlaceName(checked.data);
      // Two layers: the subcategory must belong to the category. First time, ask again;
      // second time, keep the category (what accuracy is measured on) and fall back to "other".
      if (!isValidPair(c.category, c.subcategory)) {
        if (attempt === 1) {
          lastProblem = `subcategory ${c.subcategory} is not under ${c.category}`;
          log({ ...base, ok: false, error: "subcategory outside category" });
          continue;
        }
        log({ ...base, ok: true, subcategory_fallback: true });
        return { kind: "classified", classification: { ...c, subcategory: fitSubcategory(c.category, c.subcategory) }, model: response.model, usedImage: Boolean(image) };
      }
      log({ ...base, ok: true });
      return { kind: "classified", classification: c, model: response.model, usedImage: Boolean(image) };
    }
    lastProblem = checked.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 300);
    log({ ...base, ok: false, error: "invalid output" });
  }
  throw new ClassifyError(`invalid AI output after retry (${lastProblem})`);
}

/** True when the classify step can run (credentials and model configured). */
export function aiConfigured(): boolean {
  return Boolean((process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) && process.env.AI_MODEL);
}
