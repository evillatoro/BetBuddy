import { test, expect } from "@playwright/test";
import { mockApis, watchConsole, GAME_ID, HISTORY, TIMELINE } from "./mocks.mjs";

// E2E smoke: real pages + real JS in Chromium, mocked APIs.
// Guards the 2027-01-01 regression where a module-init crash left
// chat history at one message and the timeline blank — unit tests
// can't see that class of bug; these can.

test.beforeEach(async ({ page }) => {
  await mockApis(page);
});

test("homepage loads games, pins featured first, no console errors", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/index.html");

  await expect(page.locator("#heading")).toHaveText("College Football Schedule");
  const cards = page.locator("#games .game");
  await expect(cards).toHaveCount(2);
  // Featured (live, #8 vs #1) pins above the earlier-listed game.
  await expect(cards.first()).toContainText("Georgia Bulldogs");
  await expect(cards.first().locator(".featured-badge")).toBeVisible();
  // Live emphasis: filled red LIVE pill with quarter/clock grouped
  // beside it (not buried in meta), big bold score.
  const liveRow = cards.first().locator(".live-row");
  await expect(liveRow).toBeVisible();
  await expect(liveRow).toContainText("LIVE");
  await expect(liveRow).toContainText("2nd Quarter");
  await expect(cards.first().locator(".live-badge"))
    .toHaveCSS("background-color", "rgb(185, 28, 28)");
  await expect(cards.first().locator(".live-badge"))
    .toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(cards.first().locator(".meta").first())
    .not.toContainText("2nd Quarter");
  const liveScore = cards.first().locator(".live-score");
  await expect(liveScore).toContainText("BYU Cougars 0");
  await expect(liveScore).toContainText("Georgia Bulldogs 14");
  await expect(liveScore).toHaveCSS("font-weight", "800");
  await expect(liveScore).toHaveCSS("font-size", "20px");
  await expect(cards.first()).toContainText(`${HISTORY.length} comments`);
  // Comment emphasis: active room is purple bold, the empty room
  // (mock count 0) is a white bold "be first" invitation.
  const activeHint = cards.first().locator(".chat-hint");
  await expect(activeHint).toHaveClass(/has-comments/);
  await expect(activeHint).toHaveCSS("color", "rgb(196, 181, 253)");
  await expect(activeHint).toHaveCSS("font-weight", "700");
  const emptyHint = cards.nth(1).locator(".chat-hint");
  await expect(emptyHint).toContainText("Be the first to comment");
  await expect(emptyHint).toHaveClass(/no-comments/);
  await expect(emptyHint).toHaveCSS("color", "rgb(238, 241, 246)");
  await expect(emptyHint).toHaveCSS("font-weight", "700");
  await expect(page.locator("#message")).toContainText("2 games");
  // Native date picker follows the UI language, not just the page.
  await expect(page.locator("#date")).toHaveAttribute("lang", "en-US");
  await page.locator('[data-lang="es"]').click();
  await expect(page.locator("#date")).toHaveAttribute("lang", "es-ES");
  await page.locator('[data-lang="en"]').click();
  await expect(page.locator("#date")).toHaveAttribute("lang", "en-US");

  expect(errors).toEqual([]);
});

test("homepage card opens the game chat with full history", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/index.html");
  await page.locator("#games .game").first().click();

  await expect(page).toHaveURL(new RegExp(`chat\\.html\\?gameId=${GAME_ID}`));
  // All history renders — not just the first message.
  await expect(page.locator("#messages .msg")).toHaveCount(HISTORY.length);
  await expect(page.locator("#messages")).toContainText("go dawgs!");
  await expect(page.locator("#messages")).toContainText("what a block!");
  // Scenario bubble keeps its username label (the original crash site).
  await expect(page.locator(".scenario-card .scenario-label"))
    .toContainText("eddie");
  await expect(page.locator(".scenario-card .scenario-meta"))
    .toContainText("86.3%");
  await expect(page.locator(".scenario-card .scenario-meta"))
    .toContainText("13.7%");
  await expect(page.locator(".scenario-card .scenario-score"))
    .toContainText("31");
  await expect(page.locator(".scenario-card .scenario-score"))
    .toContainText("34");
  // Scenario card spans the full chat column (not the old 85%
  // bubble): left edge at the panel padding, width = panel inner
  // width (16px padding each side + 1px borders).
  const messagesBox = await page.locator("#messages").boundingBox();
  const cardBox = await page.locator(".scenario-card").boundingBox();
  expect(Math.abs(cardBox.x - (messagesBox.x + 17)))
    .toBeLessThanOrEqual(1);
  expect(Math.abs(cardBox.width - (messagesBox.width - 34)))
    .toBeLessThanOrEqual(1);

  expect(errors).toEqual([]);
});

test("chat page: scoreboard, timeline, and predict all render", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto(
    `/chat.html?gameId=${GAME_ID}` +
    `&title=${encodeURIComponent("#8 BYU Cougars vs. #1 Georgia Bulldogs")}` +
    `&league=college-football`);

  // Scoreboard + history.
  await expect(page.locator("#scoreboard")).toBeVisible();
  // No redundant room title; rankings live in the scoreboard.
  await expect(page.locator("#title")).toHaveCount(0);
  await expect(page.locator("#away-name")).toHaveText("#8 BYU Cougars");
  await expect(page.locator("#home-name")).toHaveText("#1 Georgia Bulldogs");
  // Language toggle is homepage-only.
  await expect(page.locator("[data-lang]")).toHaveCount(0);
  await expect(page.locator("#home-score")).toHaveText("14");
  await expect(page.locator("#away-score")).toHaveText("0");
  await expect(page.locator("#score-status")).toContainText("LIVE");
  await expect(page.locator("#score-status")).toContainText("2nd Quarter");
  await expect(page.locator("#score-status"))
    .toHaveCSS("background-color", "rgb(185, 28, 28)");
  await expect(page.locator("#score-status"))
    .toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(page.locator("#score-status")).toHaveCSS("font-size", "16px");
  await expect(page.locator("#messages .msg")).toHaveCount(HISTORY.length);
  await expect(page.locator("#status")).toContainText("Connected");

  // Timeline tab: every event, newest first.
  await page.locator("#tab-timeline").click();
  const events = page.locator("#timeline-list li");
  await expect(events).toHaveCount(TIMELINE.length);
  await expect(events.first()).toContainText("Touchdown pass");
  await expect(events.first()).toContainText("0–14");
  await expect(page.locator("#timeline-empty")).toBeHidden();

  // Panel heading geometry/style, to compare Predict against.
  const headingMetrics = async (panel, heading) => {
    const panelBox = await page.locator(panel).boundingBox();
    const headingBox = await page.locator(heading).boundingBox();
    const style = await page.locator(heading).evaluate((el) => {
      const s = getComputedStyle(el);
      return { fontSize: s.fontSize, fontWeight: s.fontWeight,
        marginTop: s.marginTop, marginBottom: s.marginBottom };
    });
    return { ...style,
      dx: headingBox.x - panelBox.x, dy: headingBox.y - panelBox.y };
  };
  const timelineHeading =
    await headingMetrics("#timeline", "#timeline h2");

  // Predict tab: sliders built, all three probabilities priced,
  // market odds + Elo auto-filled from the mocked endpoints.
  await page.locator("#tab-predict").click();
  await expect(page.locator("#predict")).toBeVisible();
  await expect(page.locator('#predict-facts input[type="range"]')).toHaveCount(6);
  await expect(page.locator('#predict-weights input[type="range"]')).toHaveCount(6);
  await expect(page.locator("#predict-market")).toHaveValue("-900");
  await expect(page.locator("#predict-market-away")).toHaveValue("600");
  // No-vig: -900/+600 is 90.0% raw but 86.3% fair, raw shown small.
  await expect(page.locator("#predict-mkt")).toContainText("86.3%");
  await expect(page.locator("#predict-mkt")).toContainText("13.7%");
  await expect(page.locator("#predict-mkt-raw")).toContainText("raw 90.0%");
  await page.locator(".no-vig-tip summary").first().click();
  await expect(page.locator(".no-vig-tip").first())
    .toContainText(/vig/);
  await page.locator(".no-vig-tip summary").first().click();
  // Implied score (home-away): spread -14 / total 54 auto-fill and
  // split to market 34-20; your 73.5% vs 86.3% fair pulls the same
  // total closer to 31-23, with the beginner spread/total tooltip.
  await expect(page.locator("#predict-spread")).toHaveValue("-14");
  await expect(page.locator("#predict-total")).toHaveValue("54");
  await expect(page.locator("#predict-score")).toBeVisible();
  await expect(page.locator("#predict-score"))
    .toContainText("Implied score");
  await expect(page.locator("#predict-score-line"))
    .toContainText("34"); await expect(page.locator("#predict-score-line"))
    .toContainText("31");
  await page.locator('#predict-score .no-vig-tip summary').click();
  await expect(page.locator('#predict-score .no-vig-tip'))
    .toContainText(/Spread = expected winning margin/);
  await page.locator('#predict-score .no-vig-tip summary').click();
  await expect(page.locator("#predict-std")).toContainText("%");
  await expect(page.locator("#predict-you")).toContainText("%");
  await expect(page.locator("#predict-odds-source")).toContainText("Elo");

  // "Your beliefs, priced" matches "Game timeline" exactly:
  // same size/weight/margins and same offset within its panel.
  await page.locator("#predict").evaluate((el) => { el.scrollTop = 0; });
  await expect(page.locator("#predict h2")).toHaveText("Your beliefs, priced");
  expect(await headingMetrics("#predict", "#predict h2"))
    .toEqual(timelineHeading);

  // Moving a belief weight reprices "your model".
  const before = await page.locator("#predict-you").textContent();
  const homeWeight = page.locator('#predict-weights input[type="range"]').nth(1);
  await homeWeight.evaluate((slider) => {
    slider.value = "3";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("#predict-you")).not.toHaveText(before ?? "");
  // ...and your implied score moves with it (no longer 31-23).
  await expect(page.locator("#predict-score-line"))
    .not.toHaveText("Market 34–20 · Yours 31–23");

  expect(errors).toEqual([]);
});

test("remix shows My scenario chip and restores my weights", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto(
    `/chat.html?gameId=${GAME_ID}` +
    `&title=${encodeURIComponent("#8 BYU Cougars vs. #1 Georgia Bulldogs")}` +
    `&league=college-football`);
  await expect(page.locator("#messages .msg")).toHaveCount(HISTORY.length);
  await expect(page.locator("#my-scenario-chip")).toBeHidden();

  // Make it mine: home-advantage weight 3x (scenario card has 2x).
  await page.locator("#tab-predict").click();
  await expect(page.locator("#predict-market")).toHaveValue("-900");
  const homeWeight = page.locator('#predict-weights input[type="range"]').nth(1);
  await homeWeight.evaluate((slider) => {
    slider.value = "3";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(homeWeight).toHaveValue("3");

  // Clicking the scenario in chat remixes it and shows the chip.
  await page.locator("#tab-chat").click();
  await page.locator(".scenario-card").click();
  await expect(page.locator("#predict")).toBeVisible();
  await expect(page.locator("#predict-remix")).toContainText("eddie");
  const remixName = page.locator("#predict-remix .remix-username");
  await expect(remixName).toHaveText("eddie's");
  await expect(remixName).toHaveCSS("color", "rgb(251, 191, 36)");
  await expect(remixName).toHaveCSS("font-weight", "700");
  await expect(homeWeight).toHaveValue("2");
  const chip = page.locator("#my-scenario-chip");
  await expect(chip).toBeVisible();
  await expect(chip).toHaveText("My scenario");

  // Chip is inline at the right of the "Your beliefs, priced"
  // heading: same row (vertical overlap), heading left, chip right.
  const headingBox = await page.locator("#predict h2").boundingBox();
  const chipBox = await chip.boundingBox();
  const panelBox = await page.locator("#predict").boundingBox();
  expect(chipBox.x).toBeGreaterThan(headingBox.x + headingBox.width);
  expect(chipBox.y).toBeLessThan(headingBox.y + headingBox.height);
  expect(chipBox.y + chipBox.height).toBeGreaterThan(headingBox.y);
  expect(Math.abs((chipBox.x + chipBox.width) -
    (panelBox.x + panelBox.width - 17))).toBeLessThanOrEqual(1);

  // Chip returns to my scenario and disappears.
  await chip.click();
  await expect(homeWeight).toHaveValue("3");
  await expect(page.locator("#predict-remix")).toBeHidden();
  await expect(chip).toBeHidden();

  expect(errors).toEqual([]);
});

test("small screen scroll hint fades in until panel bottom", async ({ page }) => {
  const errors = watchConsole(page);
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto(
    `/chat.html?gameId=${GAME_ID}` +
    `&title=${encodeURIComponent("#8 BYU Cougars vs. #1 Georgia Bulldogs")}` +
    `&league=college-football`);
  await expect(page.locator("#scoreboard")).toBeVisible();
  await expect(page.locator("#messages .msg")).toHaveCount(HISTORY.length);
  // On a phone the scenario card takes the full chat width too
  // (12px panel padding each side + 1px borders), so its factor
  // table is not crowded into an 85% bubble.
  const phoneMessages = await page.locator("#messages").boundingBox();
  const phoneCard = await page.locator(".scenario-card").boundingBox();
  expect(Math.abs(phoneCard.x - (phoneMessages.x + 13)))
    .toBeLessThanOrEqual(1);
  expect(Math.abs(phoneCard.width - (phoneMessages.width - 26)))
    .toBeLessThanOrEqual(1);
  const hint = page.locator("#scroll-hint");

  // Predict overflows a phone screen: fade + chevron sit on the
  // panel's bottom edge while more sliders sit below.
  await page.locator("#tab-predict").click();
  await expect(page.locator("#predict")).toBeVisible();
  await expect(hint).toBeVisible();
  await expect(page.locator(".scroll-chevron")).toBeVisible();
  const panelBox = await page.locator("#predict").boundingBox();
  const hintBox = await hint.boundingBox();
  expect(Math.abs((hintBox.y + hintBox.height) -
    (panelBox.y + panelBox.height - 1))).toBeLessThanOrEqual(1);
  expect(Math.abs(hintBox.x - (panelBox.x + 1))).toBeLessThanOrEqual(1);
  expect(Math.abs(hintBox.width - (panelBox.width - 2)))
    .toBeLessThanOrEqual(1);

  // Scrolled to the bottom it hides; back up top it returns.
  await page.locator("#predict").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(hint).toBeHidden();
  await page.locator("#predict").evaluate((el) => { el.scrollTop = 0; });
  await expect(hint).toBeVisible();

  // Timeline never shows it.
  await page.locator("#tab-timeline").click();
  await expect(hint).toBeHidden();

  // Chat: pinned to the latest message, so no hint; scroll up
  // and it appears; back to the bottom and it hides again.
  await page.locator("#tab-chat").click();
  await page.locator("#messages").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(hint).toBeHidden();
  // Pill must clear first: while it's up it suppresses the hint.
  await expect(page.locator(".new-messages-pill")).toBeHidden();
  await page.locator("#messages").evaluate((el) => { el.scrollTop = 0; });
  await expect(hint).toBeVisible();
  // The hint itself is the tap target (not whatever sits under
  // the fade), and tapping it scrolls Chat to the bottom while
  // staying in Chat -- regression: pointer-events none let the
  // tap fall through to a scenario card, jumping to Predict.
  const hitHint = await hint.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(
      r.x + r.width / 2, r.y + r.height / 2);
    return { ok: hit === el || el.contains(hit),
      hit: hit ? hit.tagName + "." + hit.className + "#" + hit.id : null,
      rect: [r.x, r.y, r.width, r.height],
      viewport: [innerWidth, innerHeight] };
  });
  expect(hitHint.ok, JSON.stringify(hitHint)).toBe(true);
  await hint.click();
  await expect(page.locator("#messages")).toBeVisible();
  await expect(page.locator("#predict")).toBeHidden();
  await expect(page.locator("#tab-chat"))
    .toHaveAttribute("aria-selected", "true");
  await expect.poll(() => page.locator("#messages").evaluate(
    (el) => el.scrollHeight - el.scrollTop - el.clientHeight))
    .toBeLessThanOrEqual(24);
  await expect(hint).toBeHidden();

  // Desktop widths never show it, even mid-scroll on Predict.
  await page.setViewportSize({ width: 900, height: 800 });
  await page.locator("#tab-predict").click();
  await page.locator("#predict").evaluate((el) => { el.scrollTop = 0; });
  await expect(hint).toBeHidden();

  expect(errors).toEqual([]);
});

test("recap return banner leads to graded recap", async ({ page }) => {
  await mockApis(page, { final: true });
  await page.addInitScript((gameId) => {
    localStorage.setItem("betbuddy-my-calls", JSON.stringify([{
      gameId, league: "college-football",
      title: "#8 BYU Cougars vs. #1 Georgia Bulldogs",
      username: "eddie", neutral: true, postedAt: Date.now(),
    }]));
  }, GAME_ID);
  const errors = watchConsole(page);
  await page.goto("/index.html");
  const banner = page.locator("#recap-return");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("was graded");
  await expect(banner).toContainText("Georgia Bulldogs");
  await page.locator("#recap-return-link").click();
  await expect(page).toHaveURL(/recap=1/);
  await expect(page.locator("#recap")).toBeVisible();
  await expect(page.locator("#recap")).toContainText("eddie");
  expect(errors).toEqual([]);
});

test("recap return dismiss is permanent for that game", async ({ page }) => {
  await mockApis(page, { final: true });
  await page.addInitScript((gameId) => {
    // Seed only once: addInitScript reruns on reload and must not
    // resurrect a dismissed banner.
    if (!localStorage.getItem("betbuddy-my-calls")) {
      localStorage.setItem("betbuddy-my-calls", JSON.stringify([{
        gameId, league: "college-football",
        title: "#8 BYU Cougars vs. #1 Georgia Bulldogs",
        username: "eddie", neutral: true, postedAt: Date.now(),
      }]));
    }
  }, GAME_ID);
  await page.goto("/index.html");
  await expect(page.locator("#recap-return")).toBeVisible();
  await page.locator("#recap-return-dismiss").click();
  await expect(page.locator("#recap-return")).toBeHidden();
  await page.reload();
  await expect(page.locator("#games .game")).toHaveCount(2);
  await expect(page.locator("#recap-return")).toBeHidden();
});

test("my calls track record lists graded call with Brier", async ({ page }) => {
  await mockApis(page, { final: true });
  await page.addInitScript((gameId) => {
    localStorage.setItem("betbuddy-my-calls", JSON.stringify([{
      gameId, league: "college-football",
      title: "#8 BYU Cougars vs. #1 Georgia Bulldogs",
      username: "eddie", neutral: true, postedAt: Date.now(),
      scenarios: [{ postedAt: Date.now(), phase: "pre", home: 80,
        fairMarket: 60, ht: "Georgia Bulldogs", at: "BYU Cougars" }],
    }]));
  }, GAME_ID);
  await page.goto("/index.html");
  const mine = page.locator("#my-calls");
  await expect(mine).toBeVisible();
  await expect(mine).toContainText("My calls");
  await expect(mine).toContainText("1 graded");
  await expect(mine).toContainText("Georgia Bulldogs 80%");
  await expect(mine).toContainText("under 20 graded calls");
  await expect(mine).toContainText("this device only");
});

test("homepage language persists into room; user chat untranslated", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/index.html");
  await page.locator('[data-lang="es"]').click();
  await page.locator("#games .game").first().click();
  await expect(page).toHaveURL(new RegExp(`chat\\.html\\?gameId=${GAME_ID}`));
  // No toggle in the room, but the saved Spanish UI applies.
  await expect(page.locator("[data-lang]")).toHaveCount(0);
  await expect(page.locator(".back")).toContainText("Todos los partidos");
  await expect(page.locator("#status")).toContainText("Conectado");
  // User chat messages stay exactly as written.
  await expect(page.locator("#messages")).toContainText("go dawgs!");
  expect(errors).toEqual([]);
});
