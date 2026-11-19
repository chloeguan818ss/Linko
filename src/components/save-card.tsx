import Link from "next/link";
import { cardHeadline, needsInput, sourceLabel, timeAgo } from "@/lib/format";
import type { SaveCardData } from "@/lib/saves";
import { CategoryChip, NeedsInputBadge } from "./chips";
import { SafeImage } from "./safe-image";

export function SaveCard({ item, now }: { item: SaveCardData; now?: Date }) {
  const headline = cardHeadline(item);
  const where = item.place_name ?? item.topic;
  return (
    <Link
      href={`/items/${item.id}`}
      className="flex gap-3 rounded-2xl border border-neutral-200 bg-white p-3 active:bg-neutral-50"
      data-testid="save-card"
    >
      <SafeImage src={item.image_url} alt="" className="h-20 w-20 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-medium leading-snug text-neutral-900">{headline}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {needsInput(item.effective_status) ? <NeedsInputBadge /> : <CategoryChip category={item.category} />}
          {where ? <span className="truncate text-xs text-neutral-600">{where}</span> : null}
        </div>
        <p className="mt-1 text-xs text-neutral-500">
          {sourceLabel(item.source_app)} · {timeAgo(item.saved_at, now)}
        </p>
      </div>
    </Link>
  );
}

export function SkeletonCard() {
  return (
    <div className="flex gap-3 rounded-2xl border border-neutral-200 p-3" data-testid="skeleton-card" aria-busy="true">
      <div className="h-20 w-20 shrink-0 animate-pulse rounded-xl bg-neutral-200" />
      <div className="flex-1 space-y-2 py-1">
        <div className="h-4 w-4/5 animate-pulse rounded bg-neutral-200" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-neutral-200" />
        <p className="text-xs text-neutral-500">Reading the post…</p>
      </div>
    </div>
  );
}
