"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function HeaderMenu() {
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 w-11 items-center justify-center rounded-xl text-neutral-700 hover:bg-neutral-100"
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden>
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-12 z-30 w-56 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-lg">
          <Link role="menuitem" href="/setup" onClick={() => setOpen(false)} className="flex min-h-11 items-center px-4 hover:bg-neutral-50">
            Setup
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setOpen(false);
              setReporting(true);
            }}
            className="flex min-h-11 w-full items-center px-4 text-left hover:bg-neutral-50"
          >
            Report a problem
          </button>
          <form action="/auth/signout" method="post">
            <button role="menuitem" type="submit" className="flex min-h-11 w-full items-center px-4 text-left hover:bg-neutral-50">
              Sign out
            </button>
          </form>
        </div>
      ) : null}
      {reporting ? <ReportDialog onClose={() => setReporting(false)} /> : null}
    </div>
  );
}

function ReportDialog({ onClose }: { onClose: () => void }) {
  const pathname = usePathname();
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!message.trim()) return;
    setState("sending");
    const { error } = await createClient().from("bug_reports").insert({ page: pathname, message: message.trim().slice(0, 4000) });
    setState(error ? "error" : "sent");
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <div className="w-full max-w-md rounded-t-2xl bg-white p-5 sm:rounded-2xl">
        <h2 id="report-title" className="text-lg font-semibold">Report a problem</h2>
        {state === "sent" ? (
          <>
            <p className="mt-2 text-neutral-700">Thanks, the team will take a look.</p>
            <button type="button" onClick={onClose} className="mt-4 min-h-11 w-full rounded-xl bg-accent font-medium text-white">
              Close
            </button>
          </>
        ) : (
          <form onSubmit={send}>
            <label htmlFor="report-message" className="mt-2 block text-sm text-neutral-600">
              What went wrong? We save it with the page you are on ({pathname}).
            </label>
            <textarea
              id="report-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              required
              className="mt-2 w-full rounded-xl border border-neutral-300 p-3 text-base"
            />
            {state === "error" ? <p role="alert" className="mt-2 text-sm text-red-700">Could not send. Please try again.</p> : null}
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-xl border border-neutral-300 font-medium">
                Cancel
              </button>
              <button type="submit" disabled={state === "sending" || !message.trim()} className="min-h-11 flex-1 rounded-xl bg-accent font-medium text-white disabled:opacity-50">
                {state === "sending" ? "Sending…" : "Send"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
