import { defineConfig, devices } from '@playwright/test'

/**
 * The kit's browser tests: the four renderers' pages, their hydration, islands, previews and interactions in a real
 * browser (decision 0017). No SHADE instance and no server: each spec serves its page from the test (`page.route`).
 * The specs that need SHADE's test instance are in SHADE's `e2e/`, run from the SHADE workspace (decision 0020 point
 * 5.6), except the use-case starters' own: `starters/`, with `starters.config.ts` (`pnpm test:e2e:starters`). Run from
 * the root: `pnpm test:e2e [<spec>]`.
 */
export default defineConfig({
  testDir: 'tests',
  // A file runs on one worker, from top to bottom: tests in a file may build on each other.
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: process.env.CI ? 60_000 : 30_000,
  expect: { timeout: process.env.CI ? 10_000 : 5_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
})
