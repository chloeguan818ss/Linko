"use client";

import { useEffect, useRef, useState } from "react";
import { addMonths, isWeekend, monthCells, monthTitle, plannableRange, shortLabel } from "./days";

/**
 * "Other day": a bottom sheet with a month calendar. Days from today to
 * MAX_DAYS_AHEAD (60) ahead can be picked; earlier and later days are disabled.
 * Nothing changes until "Use this day".
 */
export function DateSheet({ value, now, onPick, onClose }: { value: string; now?: Date; onPick: (date: string) => void; onClose: () => void }) {
  const { first, last } = plannableRange(now);
  const [pick, setPick] = useState(value);
  const [month, setMonth] = useState(value.slice(0, 7));
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    grid.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // Focus only when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canPrev = month > first.slice(0, 7);
  const canNext = month < last.slice(0, 7);
  const arrow = "grid h-11 w-11 place-items-center rounded-xl border border-neutral-300 bg-white disabled:opacity-35";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="date-sheet-title" className="w-full max-w-md rounded-t-2xl bg-white px-4 pt-2 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="mx-auto mt-1 mb-2.5 h-1 w-10 rounded bg-neutral-300" />
        <div className="mb-1.5 flex items-center justify-between">
          <h2 id="date-sheet-title" className="text-[17px] font-semibold">
            {monthTitle(month)}
          </h2>
          <div className="flex gap-1">
            <button type="button" className={arrow} aria-label="Previous month" disabled={!canPrev} onClick={() => setMonth(addMonths(month, -1))}>
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
            </button>
            <button type="button" className={arrow} aria-label="Next month" disabled={!canNext} onClick={() => setMonth(addMonths(month, 1))}>
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 text-center text-xs text-neutral-600" aria-hidden="true">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
            <span key={i} className={`py-1.5 ${i === 0 || i === 6 ? "text-accent" : ""}`}>{d}</span>
          ))}
        </div>
        <div ref={grid} className="grid grid-cols-7 text-center">
          {monthCells(month).map((d, i) => {
            if (!d) return <span key={`b${i}`} />;
            const off = d < first || d > last;
            const on = d === pick;
            const today = d === first;
            return (
              <button
                key={d}
                type="button"
                disabled={off}
                aria-pressed={on}
                aria-label={`${shortLabel(d)}${today ? ", today" : ""}`}
                onClick={() => setPick(d)}
                className={`relative m-0.5 h-11 rounded-xl text-[15px] ${
                  on ? "bg-accent font-semibold text-white" : off ? "text-neutral-300" : isWeekend(d) ? "bg-accent-soft/60" : ""
                }`}
              >
                {Number(d.slice(8))}
                {today ? <span aria-hidden="true" className={`absolute bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${on ? "bg-white" : "bg-accent"}`} /> : null}
              </button>
            );
          })}
        </div>
        <p className="mx-0.5 mt-2 mb-3 text-[13px] text-neutral-600">Pick any day in the next 60 days. Opening hours are checked for that weekday.</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className="min-h-12 rounded-xl border border-neutral-300 bg-white font-medium">
            Cancel
          </button>
          <button type="button" onClick={() => onPick(pick)} className="min-h-12 rounded-xl bg-accent font-medium text-white">
            Use this day
          </button>
        </div>
      </div>
    </div>
  );
}
