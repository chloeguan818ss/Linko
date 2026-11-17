import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { refreshPlaces } from "@/lib/place-items";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // fail closed until CRON_SECRET is set
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * GET /api/cron/places — daily job (vercel.json "crons"). Refreshes Google
 * coordinates before they turn 30 days old, retries lookups the daily cap
 * skipped, and deletes coordinates older than 30 days.
 * Requires `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const result = await refreshPlaces(createAdminClient());
  console.info(JSON.stringify({ event: "places_cron", ...result }));
  return NextResponse.json({ ok: true, ...result });
}
