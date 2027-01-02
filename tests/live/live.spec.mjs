import { test, expect } from "@playwright/test";

// Post-deploy live smoke — READ-ONLY against production.
// Never posts, never sends chat. Run manually after a deploy:
//   npm run test:live
//   EXPECT_COMMIT=<sha-prefix> npm run test:live
// BASE_URL overrides the target (default: Render production).
// Not part of CI: playwright.config.mjs only picks up tests/e2e.

test("version endpoint responds (and matches EXPECT_COMMIT if set)", async ({ request }) => {
  const res = await request.get("/api/espn-data/version");
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  expect(body.commit).toMatch(/^[0-9a-f]{7,40}$/);
  if (process.env.EXPECT_COMMIT) {
    expect(body.commit.startsWith(process.env.EXPECT_COMMIT)).toBeTruthy();
  }
});

test("homepage loads games; room opens; chat connects; Predict renders", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/");
  const cards = page.locator("#games .game");
  await expect(cards.first()).toBeVisible({ timeout: 60_000 }); // cold start
  expect(await cards.count()).toBeGreaterThan(0);

  await cards.first().click();
  await expect(page).toHaveURL(/chat\.html\?gameId=/);
  await expect(page.locator("#scoreboard")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#status")).toContainText("Connected", { timeout: 30_000 });

  // Predict is hidden for final games; only assert it when offered.
  const predictTab = page.locator("#tab-predict");
  if (await predictTab.isVisible()) {
    await predictTab.click();
    await expect(page.locator("#predict")).toBeVisible();
    await expect(page.locator('#predict-facts input[type="range"]'))
      .toHaveCount(6);
    await expect(page.locator("#predict-you")).toContainText("%", { timeout: 30_000 });
  }

  expect(errors).toEqual([]);
});
