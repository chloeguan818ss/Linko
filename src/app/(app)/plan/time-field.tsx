"use client";

/**
 * A time box that looks the same on every phone. iPhone Safari draws a time input's
 * value in its own inner box, which sits at the top of the field once
 * `appearance: none` is set (needed so the input does not overflow). So the value
 * is shown in a plain span we lay out ourselves, and the real <input type="time">
 * lies on top of it, invisible: a tap still opens the phone's own time wheel.
 */
export function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="min-w-0 text-sm font-semibold text-neutral-700">
      {label}
      <span className="relative mt-1.5 flex h-11 items-center justify-between rounded-xl border border-neutral-300 bg-white px-3 text-base font-normal text-neutral-900 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
        <span aria-hidden="true" data-testid={`${label}-shown`}>
          {value || "--:--"}
        </span>
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] flex-none text-neutral-400" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        <input
          type="time"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 m-0 h-full w-full cursor-pointer appearance-none border-0 p-0 opacity-0"
        />
      </span>
    </label>
  );
}
