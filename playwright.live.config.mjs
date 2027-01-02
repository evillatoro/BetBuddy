import { defineConfig, devices } from "@playwright/test";

// Live post-deploy smoke config. Separate from playwright.config.mjs
// so CI (npm run test:e2e) never touches production.
export default defineConfig({
  testDir: "./tests/live",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  retries: 1,
  reporter: "list",
  use: {
    baseURL: process.env.BASE_URL || "https://betbuddy-knkw.onrender.com",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],
});
