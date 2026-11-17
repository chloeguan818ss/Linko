import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { adminClient, anonClient, createSignedInUser, deleteUser } from "./local-supabase";

type User = { id: string; client: SupabaseClient<Database> };

describe("Row Level Security (local Supabase)", () => {
  let a: User;
  let b: User;
  let aItemId: string;
  let bItemId: string;

  beforeAll(async () => {
    a = await createSignedInUser("rls-a", "Alice Example");
    b = await createSignedInUser("rls-b");

    // Saves are inserted by the server (service role); members cannot insert them.
    const insA = await adminClient()
      .from("saved_items")
      .insert({ user_id: a.id, source_url: "https://www.instagram.com/p/AAA/", title: "A's save" })
      .select("id")
      .single();
    expect(insA.error).toBeNull();
    aItemId = insA.data!.id;

    const insB = await adminClient()
      .from("saved_items")
      .insert({ user_id: b.id, source_url: "https://www.tiktok.com/@b/video/1", title: "B's save" })
      .select("id")
      .single();
    expect(insB.error).toBeNull();
    bItemId = insB.data!.id;
  });

  afterAll(async () => {
    if (a) await deleteUser(a.id);
    if (b) await deleteUser(b.id);
  });

  it("creates a profiles row for each new auth user, named from the Google name", async () => {
    const { data } = await adminClient()
      .from("profiles")
      .select("id, display_name, timezone")
      .in("id", [a.id, b.id]);
    expect(data).toHaveLength(2);
    const pa = data!.find((p) => p.id === a.id)!;
    expect(pa.display_name).toBe("Alice Example");
    expect(pa.timezone).toBe("America/Los_Angeles");
  });

  it("user A's client returns only A's saved item", async () => {
    const { data, error } = await a.client.from("saved_items").select("id, user_id");
    expect(error).toBeNull();
    expect(data).toEqual([{ id: aItemId, user_id: a.id }]);
  });

  it("user A cannot update B's saved item", async () => {
    const { data } = await a.client
      .from("saved_items")
      .update({ title: "hacked" })
      .eq("id", bItemId)
      .select("id");
    expect(data ?? []).toHaveLength(0);

    const check = await adminClient().from("saved_items").select("title").eq("id", bItemId).single();
    expect(check.data!.title).toBe("B's save");
  });

  it("user A cannot delete B's saved item", async () => {
    const { data } = await a.client.from("saved_items").delete().eq("id", bItemId).select("id");
    expect(data ?? []).toHaveLength(0);

    const check = await adminClient().from("saved_items").select("id").eq("id", bItemId);
    expect(check.data).toHaveLength(1);
  });

  it("members cannot insert saves at all (only the server does), for themselves or for B", async () => {
    for (const user_id of [a.id, b.id]) {
      const { error } = await a.client.from("saved_items").insert({ user_id, source_url: "https://example.com" });
      expect(error).not.toBeNull();
    }
  });

  it("members cannot write location fields directly (only confirm-location on the server)", async () => {
    for (const patch of [{ google_place_id: "x" }, { latitude: 1 }, { longitude: 1 }, { location_confirmed: true }]) {
      const { error } = await a.client.from("saved_items").update(patch).eq("id", aItemId);
      expect(error).not.toBeNull();
    }
  });

  it("members cannot choose or change an open's time, or resolve bug reports", async () => {
    const forged = await a.client.from("item_opens").insert({ saved_item_id: aItemId, opened_at: "2026-11-14T20:00:00Z" });
    expect(forged.error).not.toBeNull();
    const own = await a.client.from("item_opens").insert({ saved_item_id: aItemId }).select("id").single();
    expect(own.error).toBeNull();
    const moved = await a.client.from("item_opens").update({ opened_at: "2026-11-14T20:00:00Z" }).eq("id", own.data!.id);
    expect(moved.error).not.toBeNull();

    const report = await a.client.from("bug_reports").insert({ page: "/", message: "Something broke" }).select("id, user_id").single();
    expect(report.error).toBeNull();
    expect(report.data!.user_id).toBe(a.id);
    expect((await a.client.from("bug_reports").insert({ message: "x", resolved_at: new Date().toISOString() })).error).not.toBeNull();
    expect((await a.client.from("bug_reports").update({ resolved_at: new Date().toISOString() }).eq("id", report.data!.id)).error).not.toBeNull();
  });

  it("user A cannot log an open on B's item", async () => {
    const { error } = await a.client
      .from("item_opens")
      .insert({ saved_item_id: bItemId }); // user_id defaults to A; RLS must refuse B's item
    expect(error).not.toBeNull();

    const own = await a.client.from("item_opens").insert({ saved_item_id: aItemId }).select("user_id").single();
    expect(own.error).toBeNull();
    expect(own.data!.user_id).toBe(a.id);
  });

  it("user A sees only their own profile and cannot write the capture code hash", async () => {
    const { data } = await a.client.from("profiles").select("id");
    expect(data).toEqual([{ id: a.id }]);

    const { error } = await a.client
      .from("profiles")
      .update({ capture_code_hash: "x" })
      .eq("id", a.id);
    expect(error).not.toBeNull();
  });

  it("user A cannot change ai_category", async () => {
    const { error } = await a.client.from("saved_items").update({ ai_category: "place" }).eq("id", aItemId);
    expect(error).not.toBeNull();
  });

  it("the anon role sees nothing", async () => {
    const anon = anonClient();
    for (const table of ["profiles", "saved_items", "item_opens", "bug_reports"] as const) {
      const { data } = await anon.from(table).select("id");
      expect(data ?? []).toHaveLength(0);
    }
  });

  it("search_tsv finds an item by keyword", async () => {
    await adminClient()
      .from("saved_items")
      .update({ search_keywords: ["matcha", "latte"], summary: "Matcha cafe in Sawtelle" })
      .eq("id", aItemId);
    const { data } = await a.client.from("saved_items").select("id").textSearch("search_tsv", "matcha");
    expect(data).toEqual([{ id: aItemId }]);
  });
});
