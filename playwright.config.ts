import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Use a preinstalled Chromium when the environment provides one.
const preinstalled = "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/fixtures.ts",
  timeout: 120_000,
  expect: { timeout: 60_000 },
  workers: 1,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:3100",
    trace: "off",
    launchOptions: existsSync(preinstalled) ? { executablePath: preinstalled } : {},
  },
  webServer: {
    command: "npm run build && npx next start -p 3100",
    url: "http://localhost:3100",
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    // Placeholder values that only switch the AI coach on. The tests intercept /api/coach.
    env: {
      AI_COACH_ENABLED: "true",
      GEMINI_API_KEY: "test-key",
      UPSTASH_REDIS_REST_URL: "https://upstash.invalid",
      UPSTASH_REDIS_REST_TOKEN: "test-token",
      RATE_LIMIT_SALT: "test-salt",
    },
  },
});
