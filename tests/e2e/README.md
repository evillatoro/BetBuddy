# E2E smoke tests (Playwright)

Real Chromium, real `index.html` / `chat.html` / `main.js` / `chat.js`,
mocked APIs — no Spring Boot, Postgres, ESPN, or network needed.
They guard the 2027-01-01 regression where a module-init crash
truncated chat history to one message and blanked the timeline:
homepage games + featured pin, card → chat with full history
(including the scenario bubble), scoreboard, timeline, Predict
sliders/pricing, zero console/page errors on every page, plus the
core-loop round trip (`scenario-roundtrip.spec.mjs`): post a
scenario through the echoing STOMP stub, card renders, remix
restores the posted beliefs, and a final-score mock grades the
recap Brier.

## Run locally

```bash
npm install
npx playwright install chromium   # one-time browser download
npm run test:e2e
```

`playwright.config.mjs` serves `src/main/resources/static` on
127.0.0.1:4173 automatically. All `/api/**` calls and the STOMP CDN
import are mocked in `mocks.mjs` — if a page starts calling a new
endpoint, add its mock there.

## CI

Wired into `.github/workflows/ci.yml` (PR #142, Eddie pasted the
workflow edit — Muse's app has no Workflows permission). The
`test` job runs, after `node --check` / logic tests:

```yaml
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - run: npm install
      - run: npx playwright install --with-deps chromium
      - run: npm run test:e2e
      - uses: actions/upload-artifact@v4
        if: failure()
        with:
          name: playwright-report
          path: playwright-report/
          retention-days: 7
```

Notes:

- `npm install` (not `npm ci`) because there is no committed
  `package-lock.json` yet. Once one is committed, switch to `npm ci`
  and add `cache: npm` to setup-node.
- `node --check` covers all JS modules (main, chat, i18n,
  predict-math, timeline, scenario, predict).

## Live post-deploy smoke (read-only, never in CI)

`tests/live/live.spec.mjs` + `playwright.live.config.mjs` check
production after a deploy: version endpoint, homepage games,
room opens, chat connects, Predict renders. It never posts.

```bash
npm run test:live
EXPECT_COMMIT=<merged-sha-prefix> npm run test:live
BASE_URL=https://example.com npm run test:live   # other target
```
