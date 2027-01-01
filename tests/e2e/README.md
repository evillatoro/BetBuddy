# E2E smoke tests (Playwright)

Real Chromium, real `index.html` / `chat.html` / `main.js` / `chat.js`,
mocked APIs — no Spring Boot, Postgres, ESPN, or network needed.
They guard the 2027-01-01 regression where a module-init crash
truncated chat history to one message and blanked the timeline:
homepage games + featured pin, card → chat with full history
(including the scenario bubble), scoreboard, timeline, Predict
sliders/pricing, and zero console/page errors on every page.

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

## CI (Eddie: workflow edit is yours — Muse's token lacks workflow scope)

Add these steps to the `test` job in `.github/workflows/ci.yml`,
after the existing `node --check` step:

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
- While you're in there: the existing `node --check` step doesn't
  cover `js/i18n.js` or `tests/logic.test.mjs`. Suggested line:

  ```yaml
      - run: node --check src/main/resources/static/js/main.js && node --check src/main/resources/static/js/chat.js && node --check src/main/resources/static/js/i18n.js && node --test tests/logic.test.mjs
  ```
