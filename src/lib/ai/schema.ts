import * as z from "zod/v4";
import { CATEGORIES, SUBCATEGORIES } from "@/lib/taxonomy";

/**
 * Shape sent to the API as the structured output format (types and enums only;
 * the API enforces this). Kept free of numeric/length limits, which are checked
 * by `ClassificationSchema` below instead.
 */
export const ClassificationOutputFormat = z.object({
  category: z.enum(CATEGORIES),
  subcategory: z.enum(SUBCATEGORIES),
  topic: z.string(),
  places: z.array(
    z.object({
      name: z.string(),
      activity: z.string().nullable(),
      when: z.string().nullable(),
      location_hint: z.string().nullable(),
    }),
  ),
  location_hint: z.string().nullable(),
  summary: z.string(),
  search_keywords: z.array(z.string()),
  needs_others: z.boolean().nullable(),
  confidence: z.number(),
});

const blankToNull = (v: string | null) => (v && v.trim() ? v.trim() : null);

/** Most places kept from one post (a "25 best tacos" list keeps the first 10). */
export const MAX_PLACES = 10;

const clip = (v: string | null, max = 200) => (v ? v.slice(0, max) : null);

export const PlaceSchema = z.object({
  name: z.string().transform((s) => s.trim().slice(0, 200)),
  activity: z.string().nullable().transform((v) => clip(blankToNull(v))),
  when: z.string().nullable().transform((v) => clip(blankToNull(v))),
  location_hint: z.string().nullable().transform((v) => clip(blankToNull(v))),
});
export type ExtractedPlace = z.output<typeof PlaceSchema>;

/** Full validation of what came back. A failure triggers one retry, then the step fails. */
export const ClassificationSchema = ClassificationOutputFormat.extend({
  topic: z.string().trim().min(1).max(80),
  places: z.array(PlaceSchema).transform((ps) => {
    const seen = new Set<string>();
    return ps
      .filter((p) => p.name)
      .filter((p) => {
        const k = `${p.name.toLowerCase()}|${(p.activity ?? "").toLowerCase()}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, MAX_PLACES);
  }),
  location_hint: z.string().nullable().transform(blankToNull),
  summary: z
    .string()
    .trim()
    .min(1)
    .refine((s) => !s.includes("\n"), "summary must be one line")
    .refine((s) => s.split(/\s+/).length <= 12, "summary must be 12 words or fewer"),
  search_keywords: z
    .array(z.string())
    .transform((kws) => [...new Set(kws.map((k) => k.trim().toLowerCase()).filter(Boolean))])
    .refine((kws) => kws.length >= 5 && kws.length <= 10, "search_keywords must have 5 to 10 entries"),
  confidence: z.number().min(0).max(1),
});

/**
 * What classifyItem returns. place_name is the first place's name (stored on
 * saved_items as a copy of the first place, see the item_places migration).
 */
export type Classification = z.output<typeof ClassificationSchema> & { place_name: string | null };

export function withPlaceName(c: z.output<typeof ClassificationSchema>): Classification {
  return { ...c, place_name: c.places[0]?.name ?? null };
}
