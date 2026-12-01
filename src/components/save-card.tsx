import Link from "next/link";
import { cardHeadline, needsInput, sourceLabel, timeAgo } from "@/lib/format";
import type { SaveCardData } from "@/lib/saves";
import { CategoryChip, NeedsInputBadge } from "./chips";
import { SafeImage } from "./safe-image";

/**
 * One save in a list. `hideCategory` drops the category tag where the screen already
 * says it (Things to Learn). `reserveCorner` moves the source line to a bottom row across the
 * card and leaves room at its right for a control the screen places over the card (the Learn
 * status pill), outside this link so tapping it does not open the save.
 */
export function SaveCard({ item, now, hideCategory, reserveCorner }: { item: SaveCardData; now?: Date; hideCategory?: boolean; reserveCorner?: boolean }) {
  const headline = cardHeadline(item);
  const where = item.place_name ?? item.topic;
  const source = (
    <>
      {sourceLabel(item.source_app)} · {timeAgo(item.saved_at, now)}
    </>
  );
  const body = (
    <>
      <SafeImage src={item.image_url} alt="" className="h-20 w-20 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-medium leading-snug text-neutral-900">{headline}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {needsInput(item.effective_status) ? <NeedsInputBadge /> : hideCategory ? null : <CategoryChip category={item.category} />}
          {where ? <span className="truncate text-xs text-neutral-600">{where}</span> : null}
        </div>
        {reserveCorner ? null : <p className="mt-1 text-xs text-neutral-500">{source}</p>}
      </div>
    </>
  );
  return (
    <Link
      href={`/items/${item.id}`}
      className={`flex rounded-2xl border border-neutral-200 bg-white p-3 active:bg-neutral-50 ${reserveCorner ? "flex-col gap-2" : "gap-3"}`}
      data-testid="save-card"
    >
      {reserveCorner ? (
        <>
          <div className="flex gap-3">{body}</div>
          {/* Bottom row across the whole card; its right side is left free for the screen's control. */}
          <p className="flex min-h-8 items-center truncate pr-32 text-xs text-neutral-500">{source}</p>
        </>
      ) : (
        body
      )}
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
