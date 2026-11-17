import { expect, test } from "@playwright/test";
import { adminDb, seededMember } from "./support";

// Needs a local Supabase (npm run db:start) and .env.local pointing at it.
test("search finds a seeded save, opening it records one open, a category change persists", async ({ context, page, baseURL }) => {
  const member = await seededMember(context, baseURL!);
  const db = adminDb();
  try {
    const { data: bakery } = await db.from("saved_items").select("id").eq("user_id", member.userId).eq("post_id", "seed-01").single();
    const opens = async () => (await db.from("item_opens").select("id", { count: "exact", head: true }).eq("saved_item_id", bakery!.id)).count;

    await page.goto("/");
    await expect(page.getByTestId("save-card")).toHaveCount(12);
    await page.getByLabel("Search your saves").fill("cream pu");
    await expect(page.getByText("Results")).toBeVisible();
    await expect(page.getByTestId("save-card")).toHaveCount(1);
    await page.getByText("Bakery on Convoy St known for crackly cream puffs").click();

    await expect(page).toHaveURL(new RegExp(`/items/${bakery!.id}$`));
    await expect(page.getByRole("heading", { name: "Summary" })).toBeVisible();
    await expect.poll(opens).toBe(1);
    const { data: opened } = await db.from("saved_items").select("last_opened_at").eq("id", bakery!.id).single();
    expect(opened!.last_opened_at).not.toBeNull();

    await page.getByRole("button", { name: "Wrong category" }).click();
    await page.getByRole("group", { name: "What is it?" }).getByText("Learn").click();
    await page.getByLabel("Subcategory").selectOption("tip");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Learn · Tip")).toBeVisible();

    // The save re-rendered the page; that is the same visit, so still one open.
    await page.waitForTimeout(1000);
    expect(await opens()).toBe(1);

    await page.reload();
    await expect(page.getByText("Learn · Tip")).toBeVisible();
    await expect.poll(opens).toBe(2); // a reload is a new visit

    const { data: row } = await db.from("saved_items").select("category, subcategory, category_confirmed, ai_category").eq("id", bakery!.id).single();
    expect(row).toEqual({ category: "learn", subcategory: "tip", category_confirmed: true, ai_category: "place" });
  } finally {
    await member.cleanup();
  }
});
