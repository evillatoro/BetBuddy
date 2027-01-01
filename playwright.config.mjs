import { defineConfig, devices } from "@playwright/test";

// E2E smoke tests run against the static frontend only. Every API
// call (and the STOMP CDN import) is mocked in tests/e2e/mocks.mjs,
// so no Spring Boot, Postgres, ESPN, or network access is needed.
// A plain static file server is enough to serve index/chat + js.
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command:
      "python3 -m http.server 4173 --bind 127.0.0.1 " +
      "--directory src/main/resources/static",
    url: "http://127.0.0.1:4173/index.html",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
