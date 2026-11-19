/** Same rule as the saved_items_view: processing for more than 2 minutes shows as needs_input. */
export const STUCK_AFTER_MS = 2 * 60 * 1000;

export type CaptureStatus = "processing" | "ready" | "needs_input" | "failed";

export function effectiveStatus(
  row: { capture_status: string; updated_at: string | null },
  now: Date = new Date(),
): CaptureStatus {
  const status = row.capture_status as CaptureStatus;
  if (status !== "processing" || !row.updated_at) return status;
  return now.getTime() - new Date(row.updated_at).getTime() > STUCK_AFTER_MS ? "needs_input" : status;
}
