"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NeedsInputBadge } from "@/components/chips";
import { needsInput, PLAN_STATUS_LABELS, sourceLabel, timeAgo } from "@/lib/format";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { NeedsInputBox } from "./needs-input-box";
import { PlaceSection } from "./place-section";
import { PostEmbed } from "./post-embed";
import { WrongCategory, type CategoryPatch } from "./wrong-category";

export type DetailItem = Pick<
  Database["public"]["Views"]["saved_items_view"]["Row"],
  | "id" | "source_app" | "source_url" | "resolved_url" | "title" | "caption" | "image_url" | "author_name" | "user_note"
  | "summary" | "category" | "subcategory" | "category_confirmed" | "place_name" | "google_place_id" | "location_confirmed"
  | "effective_status" | "effective_error" | "plan_status" | "saved_at"
>;

/** Records one open per visit (not per render): an item_opens row and last_opened_at. */
function useRecordOpen(itemId: string) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const supabase = createClient();
    // Supabase queries only run when awaited.
    void (async () => {
      const opened = await supabase.from("item_opens").insert({ saved_item_id: itemId });
      const touched = await supabase.from("saved_items").update({ last_opened_at: new Date().toISOString() }).eq("id", itemId);
      if (opened.error || touched.error) console.warn("Could not record this open.");
    })();
  }, [itemId]);
}

export function ItemDetail({ item }: { item: DetailItem }) {
  const router = useRouter();
  useRecordOpen(item.id!);

  const processing = item.effective_status === "processing";
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [processing, router]);

  const id = item.id!;
  const link = item.resolved_url ?? item.source_url ?? "";

  async function saveCategory(patch: CategoryPatch) {
    const { error } = await createClient().from("saved_items").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
    router.refresh();
  }

  return (
    <article className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-neutral-600">
        <span>{sourceLabel(item.source_app)}</span>
        <span aria-hidden>·</span>
        <span>Saved {timeAgo(item.saved_at)}</span>
        {needsInput(item.effective_status) ? <NeedsInputBadge /> : null}
      </div>

      {needsInput(item.effective_status) ? <NeedsInputBox itemId={id} error={item.effective_error} hasCaption={Boolean(item.caption)} /> : null}

      <PostEmbed sourceApp={item.source_app} url={link} imageUrl={item.image_url} title={item.title} authorName={item.author_name} />

      {processing ? (
        <p role="status" className="rounded-xl bg-neutral-100 p-3 text-sm text-neutral-700">Reading the post… this page updates by itself.</p>
      ) : null}

      {item.summary ? (
        <section aria-labelledby="summary-heading">
          <h2 id="summary-heading" className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Summary</h2>
          <p className="mt-1 text-lg font-medium leading-snug">{item.summary}</p>
        </section>
      ) : null}

      {item.category ? (
        <WrongCategory category={item.category} subcategory={item.subcategory} confirmed={Boolean(item.category_confirmed)} save={saveCategory} />
      ) : null}

      {item.category === "place" ? (
        <PlaceSection itemId={id} placeName={item.place_name} googlePlaceId={item.google_place_id} locationConfirmed={Boolean(item.location_confirmed)} />
      ) : null}

      <NoteEditor itemId={id} initial={item.user_note ?? ""} />

      <section className="rounded-2xl border border-neutral-200 p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Original link</h2>
        <a href={link} target="_blank" rel="noopener noreferrer" className="mt-1 block break-all text-accent underline underline-offset-2">
          {link}
        </a>
      </section>

      <ItemActions itemId={id} planStatus={item.plan_status ?? "saved"} />
    </article>
  );
}

function NoteEditor({ itemId, initial }: { itemId: string; initial: string }) {
  const [note, setNote] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [state, setState] = useState<"idle" | "saving" | "error" | "saved">("idle");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState("saving");
    const value = note.trim() ? note.trim().slice(0, 2000) : null;
    const { error } = await createClient().from("saved_items").update({ user_note: value }).eq("id", itemId);
    if (error) return setState("error");
    setSaved(note);
    setState("saved");
  }

  return (
    <form onSubmit={save} className="rounded-2xl border border-neutral-200 p-4">
      <label htmlFor="note" className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
        My note
      </label>
      <textarea
        id="note"
        rows={3}
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setState("idle");
        }}
        placeholder="Add a note for later"
        className="mt-2 w-full rounded-xl border border-neutral-300 p-3 text-base"
      />
      <div className="mt-2 flex items-center gap-3">
        <button type="submit" disabled={note === saved || state === "saving"} className="min-h-11 rounded-xl border border-neutral-300 px-4 font-medium disabled:opacity-50">
          {state === "saving" ? "Saving…" : "Save note"}
        </button>
        {state === "saved" ? <span className="text-sm text-neutral-600">Saved</span> : null}
        {state === "error" ? <span role="alert" className="text-sm text-red-700">Could not save.</span> : null}
      </div>
    </form>
  );
}

function ItemActions({ itemId, planStatus }: { itemId: string; planStatus: string }) {
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = planStatus === "done";

  async function toggleDone() {
    setBusy(true);
    const { error } = await createClient()
      .from("saved_items")
      .update(done ? { plan_status: "saved", completed_at: null } : { plan_status: "done", completed_at: new Date().toISOString() })
      .eq("id", itemId);
    setBusy(false);
    if (error) setError("Could not update. Please try again.");
    else router.refresh();
  }

  async function remove() {
    setBusy(true);
    const { error } = await createClient().from("saved_items").delete().eq("id", itemId);
    if (error) {
      setBusy(false);
      setError("Could not delete. Please try again.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <section className="space-y-2 pt-2">
      <p className="text-sm text-neutral-600">Status: {PLAN_STATUS_LABELS[planStatus] ?? planStatus}</p>
      <button type="button" disabled={busy} onClick={toggleDone} className="min-h-11 w-full rounded-xl bg-accent font-medium text-white disabled:opacity-50">
        {done ? "Mark not done" : "Mark done"}
      </button>
      {!confirmDelete ? (
        <button type="button" onClick={() => setConfirmDelete(true)} className="min-h-11 w-full rounded-xl border border-neutral-300 font-medium text-red-700">
          Delete
        </button>
      ) : (
        <div role="alertdialog" aria-labelledby="delete-q" className="rounded-xl border border-red-200 bg-red-50 p-3">
          <p id="delete-q" className="font-medium">Delete this save? This cannot be undone.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => setConfirmDelete(false)} className="min-h-11 flex-1 rounded-xl border border-neutral-300 bg-white font-medium">
              Cancel
            </button>
            <button type="button" disabled={busy} onClick={remove} className="min-h-11 flex-1 rounded-xl bg-red-700 font-medium text-white disabled:opacity-50">
              Yes, delete
            </button>
          </div>
        </div>
      )}
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    </section>
  );
}
