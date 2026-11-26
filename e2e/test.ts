/*
 * What the browser tests import instead of `@playwright/test`. The kit's specs need no SHADE instance: each serves its
 * page from the test itself (`page.route`), so this is Playwright's API as it is. The specs that need SHADE's test
 * instance stay in SHADE's `e2e/` (decision 0016 point 12.6), except the use-case starters' (`starters/`, on
 * `@shadestack/e2e` from the SHADE workspace: `starters.config.ts`).
 */
export * from '@playwright/test'
