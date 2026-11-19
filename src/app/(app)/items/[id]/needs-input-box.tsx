"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const REASONS: Record<string, string> = {
  "no preview data": "Linko could not read this post.",
  "unsupported source": "Linko only reads Instagram and TikTok links.",
  "nothing to read": "The post had no text or image Linko could use.",
  "low confidence": "Linko was not sure what this is.",
  "timed out while reading the post": "Reading the post took too long.",
};

/** Paste the caption or say what it is, then "Try again" saves it and reruns processing. */
export function NeedsInputBox({ itemId, error, hasCaption }: { itemId: string; error: string | null; hasCaption: boolean }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");

  async function retry(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    setState("saving");
    const supabase = createClient();
    if (value) {
      const { error: saveError } = await supabase
        .from("saved_items")
        .update(hasCaption ? { user_note: value } : { caption: value })
        .eq("id", itemId);
      if (saveError) return setState("error");
    }
    const r = await fetch(`/api/items/${itemId}/reprocess`, { method: "POST" });
    if (!r.ok) return setState("error");
    setText("");
    setState("idle");
    router.refresh();
  }

  return (
    <section aria-labelledby="needs-heading" className="rounded-2xl border-2 border-neutral-900 p-4">
      <h2 id="needs-heading" className="font-semibold">Needs input</h2>
      <p className="mt-1 text-sm text-neutral-700">{(error && REASONS[error]) ?? "Linko needs a little help with this save."}</p>
      <form onSubmit={retry} className="mt-3">
        <label htmlFor="needs-text" className="text-sm font-medium">
          Paste the caption or type what it is
        </label>
        <textarea
          id="needs-text"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Cream puff bakery on Convoy Street"
          className="mt-1 w-full rounded-xl border border-neutral-300 p-3 text-base"
        />
        <button type="submit" disabled={state === "saving"} className="mt-2 min-h-11 w-full rounded-xl bg-accent font-medium text-white disabled:opacity-50">
          {state === "saving" ? "Trying again…" : "Try again"}
        </button>
        {state === "error" ? <p role="alert" className="mt-2 text-sm text-red-700">Could not try again. Please retry.</p> : null}
      </form>
    </section>
  );
}
