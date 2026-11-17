/**
 * npm run screenshots — phone-width (390 px) screenshots of the four screens
 * into docs/screens/, for design review. Needs a local Supabase
 * (npm run db:start) and the dev server (npm run dev) on BASE_URL.
 * Uses a throwaway member with the 12 seeded saves, deleted afterwards.
 */
import { mkdirSync } from "node:fs";
import { chromium, devices } from "@playwright/test";
import { adminDb, seededMember } from "../e2e/support";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = "docs/screens";

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {});
  const context = await browser.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const member = await seededMember(context, BASE, "screens");
  try {
    const page = await context.newPage();
    // Hide the Next.js dev badge; in full-page captures draw the fixed tab bar at the end of the page.
    await page.addInitScript(() => {
      const style = document.createElement("style");
      style.textContent = "nextjs-portal{display:none!important} html.linko-full nav[aria-label=Main]{position:static!important}";
      document.addEventListener("DOMContentLoaded", () => document.head.appendChild(style));
    });
    const shot = async (name: string, fullPage = true) => {
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.evaluate((full) => document.documentElement.classList.toggle("linko-full", full), fullPage);
      await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
      console.log(`${OUT}/${name}.png`);
    };
    const itemId = async (postId: string) =>
      (await adminDb().from("saved_items").select("id").eq("user_id", member.userId).eq("post_id", postId).single()).data!.id;

    await page.goto(`${BASE}/`);
    await page.getByTestId("save-card").first().waitFor();
    await shot("01-saves");

    await page.getByLabel("Search your saves").fill("cream pu");
    await page.getByText("Results").waitFor();
    await page.waitForTimeout(600);
    await shot("02-saves-search", false);

    await page.getByLabel("Search your saves").fill("snorkeling");
    await page.getByText("No saves found. Try another keyword.").waitFor();
    await shot("03-saves-no-results", false);

    await page.goto(`${BASE}/items/${await itemId("seed-01")}`);
    await page.getByTestId("saved-card").waitFor({ timeout: 10_000 });
    await shot("04-item-place");

    await page.getByRole("button", { name: "Wrong category" }).click();
    await page.getByText("What is it?").waitFor();
    await shot("05-item-wrong-category");

    await page.goto(`${BASE}/items/${await itemId("seed-12")}`);
    await page.getByText("Paste the caption or type what it is").waitFor({ timeout: 10_000 });
    await page.waitForTimeout(4500);
    await shot("06-item-needs-input");

    await page.goto(`${BASE}/map`);
    await page.getByText(/Needs a location/).waitFor();
    await shot("07-map");

    await page.goto(`${BASE}/learn`);
    await page.getByText("Recipes (1)").waitFor();
    await shot("08-learn");

    await page.goto(`${BASE}/`);
    await page.getByRole("button", { name: "Menu" }).click();
    await shot("09-menu", false);
  } finally {
    await member.cleanup();
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
