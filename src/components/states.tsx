import Link from "next/link";

export function ListLoading({ rows = 3, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-3 rounded-2xl border border-neutral-200 p-3">
          <div className="h-20 w-20 animate-pulse rounded-xl bg-neutral-100" />
          <div className="flex-1 space-y-2 py-1">
            <div className="h-4 w-3/4 animate-pulse rounded bg-neutral-100" />
            <div className="h-4 w-1/3 animate-pulse rounded bg-neutral-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: { href: string; label: string } }) {
  return (
    <div className="rounded-2xl border border-dashed border-neutral-300 px-5 py-10 text-center">
      <p className="font-medium text-neutral-900">{title}</p>
      {body ? <p className="mt-1 text-sm text-neutral-600">{body}</p> : null}
      {action ? (
        <Link href={action.href} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-accent px-4 font-medium text-white">
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-neutral-300 bg-neutral-50 px-5 py-6 text-center">
      <p className="font-medium text-neutral-900">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="mt-3 min-h-11 rounded-xl border border-neutral-300 bg-white px-4 font-medium">
          Try again
        </button>
      ) : null}
    </div>
  );
}
