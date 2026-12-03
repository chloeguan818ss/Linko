import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { classifyItem, ClassifyError, type ClassifyDeps, type ClassifyInput } from "./classify";

const input: ClassifyInput = {
  source_app: "instagram",
  title: "Best matcha latte in LA",
  caption: "Hidden café on Sawtelle Blvd",
  author_name: "Sawtelle Eats",
  user_note: null,
  image_url: "https://cdn.example/cover.jpg",
};

const valid = {
  category: "place",
  subcategory: "cafe",
  topic: "matcha latte",
  places: [{ name: "Hidden Café", activity: null, when: null, location_hint: "Sawtelle Blvd" }],
  location_hint: "Sawtelle, Los Angeles",
  summary: "Hidden Sawtelle café with a standout matcha latte",
  search_keywords: ["Matcha", "matcha latte", "cafe", "sawtelle", "los angeles", "matcha"],
  needs_others: false,
  confidence: 0.92,
};

function response(parsed: unknown, stop_reason = "end_turn") {
  return {
    model: "test-model",
    stop_reason,
    parsed_output: parsed,
    usage: { input_tokens: 1200, output_tokens: 150, cache_read_input_tokens: 0 },
    content: [],
  };
}

function deps(...outputs: unknown[]) {
  const parse = vi.fn();
  for (const o of outputs) parse.mockResolvedValueOnce(o);
  const logs: Record<string, unknown>[] = [];
  const d: ClassifyDeps = {
    model: "test-model",
    client: { messages: { parse } } as unknown as Pick<Anthropic, "messages">,
    fetchImage: async () => ({ mediaType: "image/jpeg", data: "aGVsbG8=" }),
    log: (f) => logs.push(f),
  };
  return { d, parse, logs };
}

describe("classifyItem", () => {
  it("returns a validated classification and normalizes keywords", async () => {
    const { d, parse } = deps(response(valid));
    const r = await classifyItem(input, d);
    expect(r.kind).toBe("classified");
    if (r.kind !== "classified") return;
    expect(r.classification.category).toBe("place");
    expect(r.classification.search_keywords).toEqual(["matcha", "matcha latte", "cafe", "sawtelle", "los angeles"]);
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it("sends the cover image and the post text, with no temperature", async () => {
    const { d, parse } = deps(response(valid));
    await classifyItem(input, d);
    const params = parse.mock.calls[0][0];
    expect(params.model).toBe("test-model");
    expect(params).not.toHaveProperty("temperature");
    expect(params.messages[0].content[0]).toMatchObject({ type: "image", source: { type: "base64", media_type: "image/jpeg" } });
    expect(params.messages[0].content[1].text).toContain("Hidden café on Sawtelle Blvd");
    expect(params.system[0].text).toContain("A recipe is always learn / recipe");
    expect(params.output_config.format).toBeDefined();
  });

  it("classifies from text alone when the image cannot be fetched", async () => {
    const { d, parse } = deps(response(valid));
    d.fetchImage = async () => null;
    const r = await classifyItem(input, d);
    expect(r.kind).toBe("classified");
    expect(parse.mock.calls[0][0].messages[0].content).toHaveLength(1);
  });

  it("skips the AI when there is no title, caption or usable image", async () => {
    const { d, parse } = deps();
    d.fetchImage = async () => null;
    const r = await classifyItem({ ...input, title: " ", caption: null }, d);
    expect(r).toEqual({ kind: "nothing_to_read" });
    expect(parse).not.toHaveBeenCalled();
  });

  it("retries once on invalid output, then succeeds", async () => {
    const { d, parse, logs } = deps(
      response({ ...valid, summary: "This summary is far too long because it has many more than twelve words in it" }),
      response(valid),
    );
    const r = await classifyItem(input, d);
    expect(r.kind).toBe("classified");
    expect(parse).toHaveBeenCalledTimes(2);
    expect(logs.map((l) => l.ok)).toEqual([false, true]);
  });

  it.each([
    ["an unknown subcategory", { ...valid, subcategory: "restaurant" }],
    ["food as a category", { ...valid, category: "food" }],
    ["too few keywords", { ...valid, search_keywords: ["a", "b"] }],
    ["confidence above 1", { ...valid, confidence: 7 }],
    ["missing output", null],
  ])("fails the step after one retry on %s", async (_name, bad) => {
    const { d, parse } = deps(response(bad), response(bad));
    await expect(classifyItem(input, d)).rejects.toBeInstanceOf(ClassifyError);
    expect(parse).toHaveBeenCalledTimes(2);
  });

  it("asks again when the subcategory is not under the category (two layers)", async () => {
    const { d, parse, logs } = deps(response({ ...valid, category: "learn", subcategory: "cafe" }), response({ ...valid, category: "learn", subcategory: "recipe" }));
    const r = await classifyItem(input, d);
    expect(parse).toHaveBeenCalledTimes(2);
    expect(r.kind === "classified" && [r.classification.category, r.classification.subcategory]).toEqual(["learn", "recipe"]);
    expect(logs[0]).toMatchObject({ ok: false, error: "subcategory outside category" });
  });

  it("keeps the category and falls back to other if the second answer still mismatches", async () => {
    const { d, parse, logs } = deps(response({ ...valid, subcategory: "recipe" }), response({ ...valid, subcategory: "tip" }));
    const r = await classifyItem(input, d);
    expect(parse).toHaveBeenCalledTimes(2);
    expect(r.kind === "classified" && [r.classification.category, r.classification.subcategory]).toEqual(["place", "other"]);
    expect(logs[1]).toMatchObject({ ok: true, subcategory_fallback: true });
  });

  it("puts the two-layer category list in the system prompt", async () => {
    const { d, parse } = deps(response(valid));
    await classifyItem(input, d);
    const system = parse.mock.calls[0][0].system[0].text as string;
    expect(system).toContain("First decide the category");
    expect(system).toContain("  - cafe: Coffee, tea or boba shop");
  });

  it("does not retry a refusal", async () => {
    const { d, parse } = deps(response(null, "refusal"));
    await expect(classifyItem(input, d)).rejects.toThrow(/declined/);
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it("logs model, latency and tokens but never post content", async () => {
    const { d, logs } = deps(response(valid));
    await classifyItem(input, d);
    expect(logs[0]).toMatchObject({ model: "test-model", input_tokens: 1200, output_tokens: 150, ok: true });
    expect(typeof logs[0].latency_ms).toBe("number");
    expect(JSON.stringify(logs)).not.toMatch(/matcha|Sawtelle/i);
  });

  it("requires AI_MODEL", async () => {
    const { d } = deps();
    await expect(classifyItem(input, { ...d, model: "" })).rejects.toThrow(/AI_MODEL/);
  });
});
