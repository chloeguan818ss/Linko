import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    const result = query();
    if (result instanceof Error) throw result;
    return { from: () => ({ select: () => ({ limit: async () => result }) }) };
  },
}));

const { GET } = await import("./route");

describe("GET /api/health", () => {
  beforeEach(() => query.mockReset());

  it("is ok when one trivial database query succeeds", async () => {
    query.mockReturnValue({ error: null });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: "ok" });
  });

  it("is 503 when the database query fails", async () => {
    query.mockReturnValue({ error: { message: "paused" } });
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, db: "unreachable" });
  });

  it("is 503 when Supabase is not configured", async () => {
    query.mockReturnValue(new Error("Missing environment variable NEXT_PUBLIC_SUPABASE_URL"));
    const res = await GET();
    expect(await res.json()).toEqual({ ok: false, db: "not configured" });
  });
});
