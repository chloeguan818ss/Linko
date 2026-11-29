"use client";

import { useState } from "react";

export type SaveLinkResponse = { ok: boolean; message?: string; error?: string; duplicate?: boolean };

async function postLink(link: string): Promise<SaveLinkResponse> {
  const res = await fetch("/api/items", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ link }),
  });
  try {
    return (await res.json()) as SaveLinkResponse;
  } catch {
    return { ok: false, error: "Could not save. Please try again." };
  }
}

/**
 * Paste an Instagram or TikTok link to save it, no Shortcut needed. Calls
 * POST /api/items; the post is then read and sorted like a Shortcut save.
 */
export function PasteLink({ onSaved, save = postLink }: { onSaved: () => void; save?: (link: string) => Promise<SaveLinkResponse> }) {
  const [link, setLink] = useState("");
  const [state, setState] = useState<"idle" | "saving">("idle");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!link.trim() || state === "saving") return;
    setState("saving");
    setResult(null);
    try {
      const r = await save(link.trim());
      if (r.ok) {
        setLink("");
        setResult({ ok: true, text: r.duplicate ? "Already in Linko." : "Saved. Linko is sorting it now." });
        onSaved();
      } else {
        setResult({ ok: false, text: r.error ?? "Could not save. Please try again." });
      }
    } catch {
      setResult({ ok: false, text: "Could not save. Check your connection and try again." });
    } finally {
      setState("idle");
    }
  }

  return (
    <form onSubmit={submit} aria-label="Add a link" className="mb-4">
      <label htmlFor="paste-link" className="mb-1.5 block text-sm font-semibold text-neutral-700">
        Add a post
      </label>
      <div className="flex gap-2">
        <input
          id="paste-link"
          type="text"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="off"
          enterKeyHint="go"
          placeholder="Paste an Instagram or TikTok link"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          className="h-12 min-w-0 flex-1 rounded-xl border border-neutral-300 bg-white px-4 text-base outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={!link.trim() || state === "saving"}
          className="h-12 shrink-0 rounded-xl bg-accent px-4 font-medium text-white disabled:opacity-50"
        >
          {state === "saving" ? "Saving…" : "Save"}
        </button>
      </div>
      {result ? (
        <p role="status" className={`mt-1.5 text-sm ${result.ok ? "text-neutral-600" : "text-red-700"}`}>
          {result.text}
        </p>
      ) : null}
    </form>
  );
}
