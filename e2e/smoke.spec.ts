import { expect, test } from "@playwright/test";

// Placeholder smoke test. Later sessions replace this with the one v1
// end-to-end test: capture -> sorted -> visible in Recent Saves.
test("home page and health check", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Linko" })).toBeVisible();

  const res = await request.get("/api/health");
  expect(res.ok()).toBe(true);
  expect(await res.json()).toEqual({ ok: true });
});
