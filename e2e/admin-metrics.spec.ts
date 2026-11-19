import { expect, test } from "@playwright/test";
import { seededMember } from "./support";

// A signed-in member who is not in ADMIN_EMAILS gets a 404 for the metrics page and its CSV.
test("non-admins get 404 on /admin/metrics", async ({ context, page, baseURL }) => {
  const member = await seededMember(context, baseURL!, "not-admin");
  try {
    const res = await page.goto("/admin/metrics");
    expect(res!.status()).toBe(404);
    await expect(page.getByText("Linko metrics")).toHaveCount(0);
    expect((await page.request.get("/admin/metrics/csv")).status()).toBe(404);
  } finally {
    await member.cleanup();
  }
});
