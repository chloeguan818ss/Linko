import { expect, test } from "@playwright/test";
import { localEnv, seededMember } from "./support";

// Needs ALLOWED_EMAILS in .env.local that does not include example.com (e.g. "@linko.test").
test("an account that is not invited is signed out and sees the invite-only page", async ({ context, page, baseURL }) => {
  localEnv();
  const allowed = process.env.ALLOWED_EMAILS ?? "";
  test.skip(!allowed.trim() || allowed.includes("example.com"), "set ALLOWED_EMAILS=@linko.test in .env.local to run this test");

  const outsider = await seededMember(context, baseURL!, "outsider", `outsider-${Date.now()}@example.com`);
  try {
    await page.goto("/");
    await expect(page).toHaveURL(/\/invite-only$/);
    await expect(page.getByRole("heading", { name: "Linko is invite-only" })).toBeVisible();

    // Signed out: the session cookie is gone, so the app sends them to sign in.
    const cookies = await context.cookies();
    expect(cookies.filter((c) => c.name.includes("auth-token") && c.value)).toHaveLength(0);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  } finally {
    await outsider.cleanup();
  }
});
