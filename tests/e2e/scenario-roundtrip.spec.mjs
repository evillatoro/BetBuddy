import { test, expect } from "@playwright/test";
import { mockApis, watchConsole, GAME_ID, HISTORY } from "./mocks.mjs";

// Core-loop round trip with stubbed APIs + echoing STOMP stub:
// Predict -> post scenario -> card renders in chat -> remix restores
// the posted beliefs. Recap grading is covered with a final score.

const roomUrl =
  `/chat.html?gameId=${GAME_ID}` +
  `&title=${encodeURIComponent("#8 BYU Cougars vs. #1 Georgia Bulldogs")}` +
  `&league=college-football`;

test("post scenario, card renders, remix restores beliefs", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApis(page);
  await page.goto(roomUrl);
  await expect(page.locator("#messages .msg")).toHaveCount(HISTORY.length);
  await expect(page.locator("#status")).toContainText("Connected");

  await page.locator("#username").fill("smoke-tester");
  await page.locator("#tab-predict").click();
  await expect(page.locator("#predict-market")).toHaveValue("-900");

  // Distinctive belief: coaching edge fact +2, weight 2x.
  const coachingFact = page.locator('#predict-facts input[type="range"]').nth(5);
  const coachingWeight = page.locator('#predict-weights input[type="range"]').nth(5);
  for (const [slider, value] of [[coachingFact, "2"], [coachingWeight, "2"]]) {
    await slider.evaluate((el, v) => {
      el.value = v;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  }
  const yourPct = await page.locator("#predict-you").textContent();
  // Team-labeled both sides: "Georgia Bulldogs x% · BYU Cougars y%".
  expect(yourPct).toMatch(/#1 Georgia Bulldogs [\d.]+% · #8 BYU Cougars [\d.]+%/);
  const homePct = yourPct.match(/Georgia Bulldogs ([\d.]+%)/)[1];

  await page.locator("#predict-post").click();
  // Preview first: exact card + public/multiple-graded warnings.
  await expect(page.locator("#post-preview")).toBeVisible();
  await expect(page.locator("#preview-card .scenario-card")).toContainText("smoke-tester");
  await expect(page.locator("#preview-public")).toContainText("public");
  await expect(page.locator("#preview-multiple")).toContainText("graded separately");
  await page.locator("#preview-confirm").click();
  await expect(page.locator("#post-preview")).toBeHidden();
  await expect(page.locator("#status")).toContainText("Connected");

  // Posting switches to Chat and the echoed card renders full-width.
  await expect(page.locator("#messages")).toBeVisible();
  const cards = page.locator("#messages .scenario-card");
  await expect(cards).toHaveCount(2); // history card + just posted
  const mine = cards.last();
  await expect(mine.locator(".scenario-label")).toContainText("smoke-tester");
  await expect(mine).toContainText("Georgia Bulldogs " + homePct);
  await expect(mine).toContainText("BYU Cougars");
  await expect(mine).toContainText(/Coaching edge/);

  // Change beliefs, then remix my card: posted values come back.
  await page.locator("#tab-predict").click();
  await coachingWeight.evaluate((el) => {
    el.value = "1";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(coachingWeight).toHaveValue("1");
  await page.locator("#tab-chat").click();
  await mine.click();
  await expect(page.locator("#predict")).toBeVisible();
  await expect(coachingFact).toHaveValue("2");
  await expect(coachingWeight).toHaveValue("2");
  await expect(page.locator("#predict-you")).toContainText("Georgia Bulldogs " + homePct);

  expect(errors).toEqual([]);
});

test("final score grades posted scenarios in recap (Brier)", async ({ page }) => {
  const errors = watchConsole(page);
  await mockApis(page, { final: true });
  await page.goto(roomUrl);

  // History scenario: home 73.5%, std 73.5%, fair market 86.3%;
  // final home win 31-23 -> Brier (1-p)^2: you/std 0.070, market 0.019.
  const recap = page.locator("#recap");
  await expect(recap).toBeVisible();
  await expect(recap).toContainText("Postgame recap");
  await expect(recap).toContainText("call");
  await expect(recap).toContainText("73.5%");
  await expect(recap).toContainText("you 0.070");
  await expect(recap).toContainText("standard 0.070");
  await expect(recap).toContainText("0.019");
  // No predicting a finished game.
  await expect(page.locator("#tab-predict")).toBeHidden();

  expect(errors).toEqual([]);
});
