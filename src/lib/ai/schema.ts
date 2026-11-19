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
  place_name: z.string().nullable(),
  location_hint: z.string().nullable(),
  summary: z.string(),
  search_keywords: z.array(z.string()),
  needs_others: z.boolean().nullable(),
  confidence: z.number(),
});

const blankToNull = (v: string | null) => (v && v.trim() ? v.trim() : null);

/** Full validation of what came back. A failure triggers one retry, then the step fails. */
export const ClassificationSchema = ClassificationOutputFormat.extend({
  topic: z.string().trim().min(1).max(80),
  place_name: z.string().nullable().transform(blankToNull),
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

export type Classification = z.output<typeof ClassificationSchema>;
