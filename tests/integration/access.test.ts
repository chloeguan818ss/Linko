import { describe, expect, it } from "vitest";
import { isInvitedUser, removeUninvitedUser } from "@/lib/access-server";
import { adminClient, createSignedInUser, deleteUser } from "./local-supabase";

describe("invite-only (local Supabase)", () => {
  const db = adminClient();

  it("a brand-new uninvited Google account is deleted and has no profiles row", async () => {
    const outsider = await createSignedInUser("outsider");
    expect((await db.from("profiles").select("id").eq("id", outsider.id)).data).toHaveLength(1); // trigger made one
    expect(await removeUninvitedUser(db, outsider.id)).toBe(true);
    expect((await db.from("profiles").select("id").eq("id", outsider.id)).data).toHaveLength(0);
    expect((await db.auth.admin.getUserById(outsider.id)).data.user).toBeNull();
  });

  it("a member removed from the list later keeps their account and saves", async () => {
    const former = await createSignedInUser("former");
    await db.from("saved_items").insert({ user_id: former.id, source_url: "https://www.instagram.com/p/K/" });
    expect(await removeUninvitedUser(db, former.id)).toBe(false);
    expect((await db.from("profiles").select("id").eq("id", former.id)).data).toHaveLength(1);
    await deleteUser(former.id);
  });

  it("isInvitedUser follows ALLOWED_EMAILS", async () => {
    const user = await createSignedInUser("invited");
    const prev = process.env.ALLOWED_EMAILS;
    process.env.ALLOWED_EMAILS = user.email;
    expect(await isInvitedUser(db, user.id)).toBe(true);
    process.env.ALLOWED_EMAILS = "someone-else@example.com";
    expect(await isInvitedUser(db, user.id)).toBe(false);
    process.env.ALLOWED_EMAILS = prev;
    await deleteUser(user.id);
  });
});
