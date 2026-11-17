import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedItems } from "../../scripts/seed-data";
import { adminClient, createSignedInUser, deleteUser } from "./local-supabase";

describe("search_saved_items (local Supabase, seeded saves)", () => {
  let a: Awaited<ReturnType<typeof createSignedInUser>>;
  let b: Awaited<ReturnType<typeof createSignedInUser>>;
  const search = async (q: string, who = a) => {
    const { data, error } = await who.client.rpc("search_saved_items", { q }).select("summary, post_id");
    if (error) throw error;
    return data ?? [];
  };

  beforeAll(async () => {
    a = await createSignedInUser("search-a");
    b = await createSignedInUser("search-b");
    const { error } = await adminClient().from("saved_items").insert(seedItems(a.id));
    if (error) throw error;
  });
  afterAll(async () => {
    if (a) await deleteUser(a.id);
    if (b) await deleteUser(b.id);
  });

  it('"cream puffs" finds the bakery whose keywords include it', async () => {
    expect((await search("cream puffs")).map((r) => r.post_id)).toEqual(["seed-01"]);
  });

  it('prefix match: "cream pu" finds it while typing', async () => {
    expect((await search("cream pu")).map((r) => r.post_id)).toEqual(["seed-01"]);
  });

  it('"chicken rice" finds the recipe', async () => {
    expect((await search("chicken rice")).map((r) => r.post_id)).toEqual(["seed-07"]);
  });

  it("searches the member's note, place name and topic too", async () => {
    expect((await search("weekday")).map((r) => r.post_id)).toEqual(["seed-02"]); // user_note
    expect((await search("moss")).map((r) => r.post_id)).toEqual(["seed-04"]); // place_name
  });

  it("no match and punctuation-only input return nothing", async () => {
    expect(await search("snorkeling")).toEqual([]);
    expect(await search("!!!")).toEqual([]);
  });

  it("another member's saves are never returned", async () => {
    expect(await search("cream puffs", b)).toEqual([]);
  });
});
