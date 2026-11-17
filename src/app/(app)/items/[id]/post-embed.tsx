"use client";

import { useEffect, useRef, useState } from "react";
import { SafeImage } from "@/components/safe-image";

export const EMBED_TIMEOUT_MS = 4000;

type Props = {
  sourceApp: string | null;
  url: string; // resolved_url or source_url
  imageUrl: string | null;
  title: string | null;
  authorName: string | null;
};

/** TikTok post id from /video/<id> or /photo/<id>. */
export function tiktokId(url: string): string | null {
  return url.match(/tiktok\.com\/@[^/]+\/(?:video|photo)\/(\d+)/)?.[1] ?? null;
}

/** Instagram permalink for /p/, /reel/ or /tv/ posts. */
export function instagramPermalink(url: string): string | null {
  const m = url.match(/instagram\.com\/(p|reel|tv)\/([A-Za-z0-9_-]+)/);
  return m ? `https://www.instagram.com/${m[1]}/${m[2]}/` : null;
}

declare global {
  interface Window {
    instgrm?: { Embeds: { process: () => void } };
  }
}

/**
 * Shows the post itself where possible:
 * - TikTok: Embed Player iframe https://www.tiktok.com/player/v1/{id}; ready when it
 *   posts {"x-tiktok-player": true, type: "onPlayerReady"} (TikTok for Developers, Embed Player).
 * - Instagram: the standard embed (blockquote.instagram-media + instagram.com/embed.js);
 *   ready when embed.js has rendered its iframe and that iframe has loaded.
 * If nothing is ready within 4 seconds, or for any other source, shows the saved card.
 */
export function PostEmbed({ sourceApp, url, imageUrl, title, authorName }: Props) {
  const ttId = sourceApp === "tiktok" ? tiktokId(url) : null;
  const igLink = sourceApp === "instagram" ? instagramPermalink(url) : null;
  const canEmbed = Boolean(ttId || igLink);
  const [state, setState] = useState<"loading" | "ready" | "failed">(canEmbed ? "loading" : "failed");
  const igBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!canEmbed) return;
    const timer = setTimeout(() => setState((s) => (s === "loading" ? "failed" : s)), EMBED_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [canEmbed]);

  useEffect(() => {
    if (!ttId) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== "https://www.tiktok.com") return;
      const data = typeof e.data === "string" ? safeJson(e.data) : e.data;
      if (data && data["x-tiktok-player"] && data.type === "onPlayerReady") setState("ready");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [ttId]);

  useEffect(() => {
    if (!igLink || !igBox.current) return;
    const box = igBox.current;
    const watch = new MutationObserver(() => {
      const frame = box.querySelector("iframe");
      if (frame && !frame.dataset.linkoWatched) {
        frame.dataset.linkoWatched = "1";
        frame.addEventListener("load", () => setState("ready"));
      }
    });
    watch.observe(box, { childList: true, subtree: true });
    if (window.instgrm) {
      window.instgrm.Embeds.process();
    } else if (!document.querySelector('script[src="https://www.instagram.com/embed.js"]')) {
      const s = document.createElement("script");
      s.src = "https://www.instagram.com/embed.js";
      s.async = true;
      s.onerror = () => setState("failed");
      document.body.appendChild(s);
    }
    return () => watch.disconnect();
  }, [igLink]);

  const savedCard = (
    <div className="overflow-hidden rounded-2xl border border-neutral-200" data-testid="saved-card">
      <SafeImage src={imageUrl} alt={title ?? "Saved post"} className="aspect-square w-full" />
      <div className="p-4">
        {title ? <p className="font-medium">{title}</p> : null}
        {authorName ? <p className="mt-0.5 text-sm text-neutral-600">{authorName}</p> : null}
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex min-h-11 items-center justify-center rounded-xl border border-neutral-300 font-medium"
        >
          Open original
        </a>
      </div>
    </div>
  );

  if (state === "failed") return savedCard;

  return (
    <div>
      {state === "loading" ? (
        <p className="mb-2 text-sm text-neutral-500" role="status">
          Loading the post…
        </p>
      ) : null}
      {ttId ? (
        <iframe
          src={`https://www.tiktok.com/player/v1/${ttId}?description=1`}
          title="TikTok post"
          allow="fullscreen; encrypted-media"
          className="mx-auto aspect-[9/16] w-full max-w-[325px] rounded-2xl border border-neutral-200"
        />
      ) : (
        <div ref={igBox} className="mx-auto max-w-[540px]">
          <blockquote className="instagram-media" data-instgrm-permalink={igLink!} data-instgrm-version="14" style={{ margin: 0, width: "100%" }}>
            <a href={igLink!} target="_blank" rel="noopener noreferrer">
              View this post on Instagram
            </a>
          </blockquote>
        </div>
      )}
    </div>
  );
}

function safeJson(s: string): Record<string, unknown> | null {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
