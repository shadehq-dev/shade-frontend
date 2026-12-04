import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { siteE2eConfig } from '@shadestack/e2e/module-config'

/*
 * The use-case starters' browser tests that need SHADE's test instance (decision 0016 point 12.6): run in the SHADE
 * workspace, where `@shadestack/e2e` starts the instance from the SHADE pinned there, builds the starter against it and
 * serves it (`astro preview`), as the site's tests do. Run from the root: `pnpm test:e2e:starters [<starter>…]` (after
 * `pnpm --dir shade build` in the workspace, as for SHADE's own browser tests). One starter at a time has the instance:
 * `run-starters.mjs` runs each in turn and passes its name here as E2E_STARTER.
 *
 * - `shop`: the commerce plugin with its site tests' content (products and stock, Ann's shipped order) and the payments
 *   plugin's stand-in for Mollie.
 * - `bookings`: the appointments plugin with its site tests' content (opening hours, two locations, Max's appointment).
 * - `shop-and-booking`: both.
 *
 * The commerce plugin's content puts its product pages on the website plugin's pages, and the appointments plugin's its
 * Booking starter, so the website plugin is installed too; a starter never reads it. The site is in Dutch, the
 * instance's default language, so the payment page sends the customer back to `/order`, unprefixed.
 */
const here = fileURLToPath(new URL('.', import.meta.url))
const plugin = (name: string) => new URL(`../../plugins/${name}`, import.meta.url)

const PLUGINS: Record<string, string[]> = {
  'shop': ['payments', 'website', 'commerce'],
  'bookings': ['website', 'appointments'],
  'shop-and-booking': ['payments', 'website', 'commerce', 'appointments']
}
const starter = process.env.E2E_STARTER ?? ''
if (!Object.hasOwn(PLUGINS, starter)) throw new Error(`Give E2E_STARTER (${Object.keys(PLUGINS).join(', ')}), or run pnpm test:e2e:starters`)

process.env.SITE_LANGUAGE = 'nl'
// The payments plugin's Mollie answered by the stand-in (siteE2eConfig passes the environment on to the site server).
process.env.E2E_STAND_INS = JSON.stringify(PLUGINS[starter]!.includes('payments') ? { 'payments.mollie': 'mollie' } : {})

const config = siteE2eConfig(new URL(`../starters/${starter}`, import.meta.url), {
  plugins: PLUGINS[starter]!.map(plugin)
})

export default {
  ...config,
  testDir: join(here, 'starters'),
  testMatch: new RegExp(String.raw`[\\/]${starter}\.spec\.ts$`),
  outputDir: join(here, 'test-results', 'starters'),
  reporter: process.env.CI ? [['github'], ['html', { open: 'never', outputFolder: join(here, 'playwright-report', 'starters') }]] : 'list'
}
