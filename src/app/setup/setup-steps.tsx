"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { createCaptureCode } from "./actions";

type Props = {
  codeCreatedAt: string | null;
  shortcutUrl: string | null;
  /** Server time when the page loaded; saves after this count as the test save. */
  serverNow: string;
};

export function SetupSteps({ codeCreatedAt, shortcutUrl, serverNow }: Props) {
  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-8">
      <h1 className="text-3xl font-bold tracking-tight">Set up Linko</h1>
      <p className="mt-1 text-neutral-500">Four steps on your iPhone. About two minutes.</p>
      <ol className="mt-8 space-y-8">
        <Step n={1} title="Generate my code">
          <CodeStep hasCode={codeCreatedAt !== null} createdAt={codeCreatedAt} />
        </Step>
        <Step n={2} title="Install the Shortcut">
          {shortcutUrl ? (
            <a
              href={shortcutUrl}
              className="inline-block rounded-xl bg-neutral-900 px-4 py-3 font-medium text-white dark:bg-white dark:text-neutral-900"
            >
              Get the Save to Linko Shortcut
            </a>
          ) : (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              The Shortcut link is not set up yet. Ask the team lead for it.
            </p>
          )}
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
            <li>Open the link above on your iPhone.</li>
            <li>Tap Add Shortcut.</li>
            <li>Paste your code when asked.</li>
          </ol>
        </Step>
        <Step n={3} title="Try it">
          <p className="text-sm">In Instagram or TikTok tap Share, then More, then Save to Linko.</p>
          <FirstSaveStatus since={serverNow} />
        </Step>
        <Step n={4} title="Add Linko to your Home Screen">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>In Safari, tap the Share button at the bottom of the screen.</li>
            <li>Scroll down and tap Add to Home Screen.</li>
          </ol>
        </Step>
      </ol>
      <Link href="/" className="mt-10 block text-center text-sm underline underline-offset-2">
        Done, go to my saves
      </Link>
    </main>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li>
      <h2 className="text-lg font-semibold">
        <span className="mr-2 text-neutral-400">Step {n}</span>
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </li>
  );
}

function CodeStep({ hasCode, createdAt }: { hasCode: boolean; createdAt: string | null }) {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  function generate(isReset: boolean) {
    if (isReset && !window.confirm("Your old code will stop working. The Shortcut will need the new code. Continue?")) {
      return;
    }
    setError(null);
    setCopied(false);
    startTransition(async () => {
      const result = await createCaptureCode();
      if (result.ok) setCode(result.code);
      else setError(result.error);
    });
  }

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setError("Could not copy. Select the code and copy it by hand.");
    }
  }

  return (
    <div>
      {code ? (
        <div className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
          <p className="select-all text-center font-mono text-2xl tracking-wider" data-testid="capture-code">
            {code}
          </p>
          <button
            type="button"
            onClick={copy}
            className="mt-3 w-full rounded-xl bg-neutral-900 px-4 py-3 font-medium text-white dark:bg-white dark:text-neutral-900"
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <p className="mt-3 text-sm font-medium text-amber-700">
            Copy it now. This code will not be shown again.
          </p>
        </div>
      ) : hasCode ? (
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          You already have a code{createdAt ? ` (created ${new Date(createdAt).toLocaleDateString("en-US")})` : ""}. It is
          only shown once. If you lost it, reset it below.
        </p>
      ) : (
        <button
          type="button"
          onClick={() => generate(false)}
          disabled={pending}
          className="w-full rounded-xl bg-neutral-900 px-4 py-3 font-medium text-white disabled:opacity-60 dark:bg-white dark:text-neutral-900"
        >
          {pending ? "Generating…" : "Generate my code"}
        </button>
      )}
      {code || hasCode ? (
        <button
          type="button"
          onClick={() => generate(true)}
          disabled={pending}
          className="mt-3 text-sm text-neutral-500 underline underline-offset-2"
        >
          {pending ? "Generating…" : "Reset my code"}
        </button>
      ) : null}
      {error ? <p role="alert" className="mt-2 text-sm text-red-600">{error}</p> : null}
    </div>
  );
}

type FirstSave = { title: string | null; capture_status: string };

function FirstSaveStatus({ since }: { since: string }) {
  const [save, setSave] = useState<FirstSave | null>(null);

  const done = save !== null && (save.title !== null || save.capture_status !== "processing");

  useEffect(() => {
    if (done) return;
    const supabase = createClient();
    let stopped = false;
    async function poll() {
      const { data } = await supabase
        .from("saved_items")
        .select("title, capture_status")
        .gte("saved_at", since)
        .order("saved_at", { ascending: true })
        .limit(1);
      if (!stopped && data && data.length > 0) setSave(data[0]);
    }
    poll();
    const timer = setInterval(poll, 3000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [since, done]);

  return (
    <p
      role="status"
      aria-live="polite"
      className={`mt-3 flex items-center gap-2 rounded-lg p-3 text-sm ${
        save ? "bg-green-50 text-green-800" : "bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400"
      }`}
    >
      <span
        aria-hidden
        className={`inline-block h-2.5 w-2.5 rounded-full ${save ? "bg-green-500" : "animate-pulse bg-neutral-400"}`}
      />
      {save
        ? save.title
          ? `It worked! Saved: ${save.title}`
          : save.capture_status === "processing"
            ? "It worked! Your save arrived. Reading the post…"
            : "It worked! Your save arrived."
        : "Waiting for your first save…"}
    </p>
  );
}
