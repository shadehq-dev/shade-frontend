import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { siteE2eConfig } from '@shadestack/e2e/plugin-config'

/*
 * The use-case starters' browser tests that need SHADE's test instance (decision 0016 point 12.6): run in the SHADE
 * workspace, where `@shadestack/e2e` starts the instance from the SHADE pinned there, builds the starter against it and
 * serves it (`astro preview`), as the site's tests do. Run from the root: `pnpm test:e2e:starters` (after
 * `pnpm --dir shade build` in the workspace, as for SHADE's own browser tests).
 *
 * The shop and booking starter, on the commerce and appointments plugins with their site tests' content: products and
 * stock, the payments plugin's stand-in for Mollie, opening hours and two locations, and SHADE's site visitor. The
 * commerce plugin's content puts its product pages on the website plugin's pages, so the website plugin is installed
 * too; the starter never reads it. The site is in Dutch, the instance's default language, so the payment page sends the
 * customer back to `/order`, unprefixed.
 */
const here = fileURLToPath(new URL('.', import.meta.url))
const plugin = (name: string) => new URL(`../../plugins/${name}`, import.meta.url)

process.env.SITE_LANGUAGE = 'nl'
// The payments plugin's Mollie answered by the stand-in (siteE2eConfig passes the environment on to the site server).
process.env.E2E_STAND_INS = JSON.stringify({ 'payments.mollie': 'mollie' })

const config = siteE2eConfig(new URL('../starters/shop-and-booking', import.meta.url), {
  plugins: [plugin('payments'), plugin('website'), plugin('commerce'), plugin('appointments')]
})

export default {
  ...config,
  testDir: join(here, 'starters'),
  outputDir: join(here, 'test-results', 'starters'),
  reporter: process.env.CI ? [['github'], ['html', { open: 'never', outputFolder: join(here, 'playwright-report', 'starters') }]] : 'list'
}
