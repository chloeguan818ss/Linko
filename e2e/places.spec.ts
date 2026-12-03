import { expect, test } from "@playwright/test";
import { adminDb, seededMember } from "./support";

// Needs a local Supabase (npm run db:start) and .env.local pointing at it. No Google key needed:
// "Confirm location" accepts the stored match without calling Google.
test("a save with two places: Confirm location confirms one place in one tap; an activity shows its time", async ({ context, page, baseURL }) => {
  const member = await seededMember(context, baseURL!);
  const db = adminDb();
  try {
    const { data: tacos } = await db.from("saved_items").select("id").eq("user_id", member.userId).eq("post_id", "seed-02").single();
    await page.goto(`/items/${tacos!.id}`);
    await expect(page.getByRole("heading", { name: "Places (2)" })).toBeVisible();

    const churros = page.getByRole("article", { name: "Pier Churro Cart" });
    await expect(churros.getByText("Linko found this location. Is it right?")).toBeVisible();
    await churros.getByRole("button", { name: "Confirm location" }).click();
    await expect(churros.getByText("Location confirmed")).toBeVisible();
    await expect(churros.getByRole("link", { name: "Directions" })).toBeVisible();
    // Confirm did not open the search box (that is Change location).
    await expect(page.getByLabel("Place name, address or Google Maps link")).toHaveCount(0);

    const { data: row } = await db.from("item_places").select("location_confirmed, google_place_id").eq("saved_item_id", tacos!.id).eq("name", "Pier Churro Cart").single();
    expect(row).toEqual({ location_confirmed: true, google_place_id: "seed-place-pier-churros" });

    // Change location opens the search; pasting into it works.
    await churros.getByRole("button", { name: "Change location" }).click();
    const box = page.getByLabel("Place name, address or Google Maps link");
    await box.click();
    await page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement;
      const dt = new DataTransfer();
      dt.setData("text/plain", "Pier Churro Cart, Ocean Beach");
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await box.pressSequentially(" SD");
    await expect(box).toHaveValue(/SD$/);

    const { data: market } = await db.from("saved_items").select("id").eq("user_id", member.userId).eq("post_id", "seed-06").single();
    await page.goto(`/items/${market!.id}`);
    const activity = page.getByRole("article", { name: "Night market at Convoy Street" });
    await expect(activity.getByText("When: Saturday 5-10 pm")).toBeVisible();
    await expect(activity.getByRole("button", { name: "Find location" })).toBeVisible();
  } finally {
    await member.cleanup();
  }
});
