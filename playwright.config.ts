import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against their own database (drush_hour_test) and their own server on port 3072,
// so they never touch your development data. The test database is migrated and reseeded on every run.
const PORT = 3072;
const env = {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/drush_hour_test",
  BETTER_AUTH_URL: `http://localhost:${PORT}`,
  NEXT_DIST_DIR: ".next-test",
  ANTHROPIC_API_KEY: "",
  // No model at all: a blank key is not enough, because in development the app also uses the Claude Code login on this
  // computer (src/lib/claude/index.ts). The tests expect the answers the app gives without a model, and must not spend
  // anyone's Claude plan.
  CLAUDE_VIA: "off",
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } }],
  webServer: {
    command: `npx drizzle-kit migrate && npx tsx --env-file=.env.local scripts/seed.ts && npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/sign-in`,
    timeout: 180_000,
    reuseExistingServer: false,
    env,
  },
});
