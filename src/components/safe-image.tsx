"use client";

import { useState } from "react";

/**
 * Lazy-loaded cover image. Instagram/TikTok image links expire, so a missing or
 * broken image falls back to a neutral placeholder. Plain <img>: covers come
 * from many CDNs, and next/image would need every host configured.
 */
export function SafeImage({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <div aria-hidden className={`flex items-center justify-center bg-neutral-100 text-neutral-400 ${className ?? ""}`}>
        <svg viewBox="0 0 24 24" className="h-1/3 w-1/3" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="9" cy="10" r="2" />
          <path d="M21 17l-5-5-8 8" />
        </svg>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={`bg-neutral-100 object-cover ${className ?? ""}`}
    />
  );
}
