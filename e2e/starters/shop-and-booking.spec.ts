import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { expectAccessible } from '@shadestack/e2e/a11y'
import { signIn } from '@shadestack/e2e/helpers'
import { PREVIEW_FILE } from '@shadestack/e2e/site-paths'

/*
 * The shop and booking starter (starters/shop-and-booking), built against SHADE's test instance with the commerce and
 * appointments plugins' site tests' content (starters.config.ts): the products Mok (€ 12,50, five in stock) and Poster
 * (two sizes), the payments plugin's stand-in for Mollie, opening hours every day with the locations Noord and Zuid,
 * Ann's shipped order 2026-900001 and Max's appointment at Noord. The site is in Dutch. Its pages use only the plugins'
 * client packages and SHADE's accounts, never the website plugin.
 */

const { api, admin, visitor } = JSON.parse(readFileSync(PREVIEW_FILE, 'utf8')) as { api: string, admin: { email: string, password: string }, visitor: { email: string, password: string } }
/** The appointments plugin's site content's newcomer, with an appointment at Noord and Ann's password. */
const MAX = 'max@voorbeeld.test'

test.beforeAll(async ({ browser }) => {
  // The shop sends customers back from paying to its Order page setting: the starter's `/order`, as its README says.
  const page = await browser.newPage()
  await signIn(page, admin.email, admin.password, { at: api })
  const catalog = await (await page.request.get(`${api}/api/packages/catalog`)).json() as { name: string, settings: { values: Record<string, unknown> } | null }[]
  const values = catalog.find(plugin => plugin.name === 'commerce')!.settings!.values
  expect((await page.request.put(`${api}/api/packages/catalog/commerce/settings`, { data: { values: { ...values, confirmationPath: 'order' } } })).ok()).toBe(true)
  // The live free times are the appointments plugin's optional realtime capability, which an admin switches on.
  expect((await page.request.put(`${api}/api/packages/capabilities/appointments/realtime`, { data: { on: true } })).ok()).toBe(true)
  await page.close()
})

/** Puts the large poster in the cart from its page. */
async function addPoster(page: Page) {
  await page.goto('/products/poster')
  await page.getByLabel('Kies').selectOption('POS-L')
  await page.getByRole('button', { name: 'In winkelwagen' }).click()
  await expect(page.getByRole('status')).toContainText('Toegevoegd aan je winkelwagen.')
}

/** Fills in the checkout form, terms ticked, and checks out: on to the stand-in's payment page. */
async function checkOut(page: Page, name: string) {
  await page.getByLabel('Naam').fill(name)
  await page.getByLabel('E-mail').fill(`${name.split(' ')[0]!.toLowerCase()}@example.test`)
  await page.getByLabel('Straat').fill('Havenstraat')
  await page.getByLabel('Huisnummer').fill('1')
  await page.getByLabel('Postcode').fill('1011 AB')
  await page.getByLabel('Plaats').fill('Amsterdam')
  await page.getByLabel('Ik ga akkoord met de algemene voorwaarden.').check()
  await page.getByRole('button', { name: 'Afrekenen' }).click()
}

/** Signs in on the account page, as the person would. */
async function signInAs(page: Page, email: string) {
  await page.goto('/account')
  await expect(page.getByText('Log in om je bestellingen en afspraken te zien.')).toBeVisible()
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Wachtwoord').fill(visitor.password)
  await page.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByText('Ingelogd als')).toBeVisible()
}

test('a customer buys from the shop and pays, and the order page shows it paid', async ({ page }) => {
  // The shop: each product with today's price, linking to its own page.
  await page.goto('/')
  const mug = page.getByRole('listitem').filter({ hasText: 'Mok' })
  await expect(mug).toContainText('€ 12,50')
  await expect(page.getByRole('listitem').filter({ hasText: 'Poster' })).toContainText('kies uit 2')
  await expectAccessible(page)
  await mug.getByRole('link', { name: 'Mok' }).click()

  await expect(page).toHaveURL(/\/products\/mok$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mok')
  await page.getByRole('button', { name: 'In winkelwagen' }).click()
  await expect(page.getByRole('status')).toContainText('Toegevoegd aan je winkelwagen.')
  await expectAccessible(page)
  await addPoster(page)
  // One cart, its id kept in the browser where the shop's own starter components keep it.
  expect(await page.evaluate(() => localStorage.getItem('shade.kept.cart'))).toMatch(/^"[0-9a-f-]{36}"$/)

  // The cart: its lines and totals from the shop; a quantity changed in place, with the keyboard.
  await page.getByRole('link', { name: 'Naar je winkelwagen' }).click()
  const table = page.getByRole('table', { name: 'Je winkelwagen' })
  await expect(table.locator('tbody tr')).toHaveCount(2)
  await expect(table.getByRole('row', { name: /Totaal/ })).toContainText('€ 42,45')
  await expectAccessible(page)
  await page.getByLabel('Aantal van Mok').fill('2')
  await page.getByLabel('Aantal van Mok').press('Tab')
  await expect(table.getByRole('row', { name: /Totaal/ })).toContainText('€ 54,95')

  // Sent without the details, nothing is placed and the first missing field has the focus.
  await page.getByRole('button', { name: 'Afrekenen' }).click()
  await expect(page.getByLabel('Naam')).toBeFocused()
  await expect(page.getByLabel('Naam')).toHaveAttribute('aria-invalid', 'true')
  await checkOut(page, 'Ann de Vries')
  await expect(page.getByText('Te betalen: € 54.95')).toBeVisible()
  await page.getByRole('button', { name: 'Betalen', exact: true }).click()

  // Back on the order page: paid, and the cart is gone.
  await expect(page).toHaveURL(/\/order\?order=/)
  await expect(page.getByRole('status')).toHaveText('Bedankt, je bestelling is betaald.', { timeout: 15_000 })
  await expect(page.getByText(/Bestelnummer \d{4}-\d+/)).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('shade.kept.cart'))).toBe('""')
  await expectAccessible(page)
})

test('the order page shows the payment as soon as it comes in, after the customer is back', async ({ page }) => {
  await addPoster(page)
  await page.goto('/cart')
  await expect(page.getByRole('table', { name: 'Je winkelwagen' })).toBeVisible()
  await checkOut(page, 'Bo de Wit')
  // The bank confirms two seconds after the customer is back: the page follows the shop's server-sent events.
  const stream = page.waitForRequest(request => request.url().includes('/order-status') && (request.headers().accept ?? '').includes('text/event-stream'))
  await page.getByRole('button', { name: 'Betalen, later bevestigd' }).click()
  await expect(page).toHaveURL(/\/order\?order=/)
  await expect(page.getByRole('status')).toHaveText('Je betaling wordt verwerkt…')
  await stream
  // Well before the page's own check every 30 seconds.
  await expect(page.getByRole('status')).toHaveText('Bedankt, je bestelling is betaald.', { timeout: 10_000 })
})

test('a visitor pages through the free times and books one, and is asked to confirm it by email', async ({ page }) => {
  // The page's clock, so the time a person takes to fill in the form passes at once.
  await page.clock.install()
  await page.goto('/book')
  const first = page.getByRole('radio').first()
  await expect(first).toBeVisible()
  await expect(page.getByLabel('Vestiging').locator('option')).toHaveText(['Kies een vestiging', 'Noord', 'Zuid'])
  const today = await first.getAttribute('value')
  await expect(page.getByRole('button', { name: 'Eerder' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Later' }).click()
  await expect(page.getByRole('radio').first()).not.toHaveAttribute('value', today!)
  await page.getByRole('button', { name: 'Eerder' }).click()
  await expect(page.getByRole('radio').first()).toHaveAttribute('value', today!)
  // The times follow other bookings live: the plugin's socket is open.
  await expect(page.getByText('De vrije tijden veranderen mee als anderen boeken.')).toBeVisible()
  await expectAccessible(page)

  // Without a location and the details nothing is sent, and the first thing missing has the focus.
  await page.getByRole('button', { name: 'Boek' }).click()
  await expect(page.getByLabel('Vestiging')).toBeFocused()
  await expect(page.getByRole('status')).toHaveText('')

  await page.getByLabel('Vestiging').selectOption({ label: 'Zuid' })
  await expect(page.getByRole('radio').first()).toHaveAttribute('value', today!)
  await page.getByRole('radio').first().check()
  await page.getByLabel('Naam').fill('Ann de Vries')
  await page.getByLabel('E-mail').fill('ann@example.test')
  // The business asks for consent: the box shows its text in the site's language.
  await page.getByLabel('Ik ga akkoord dat mijn gegevens voor deze afspraak worden gebruikt.').check()
  // A form sent within three seconds is a bot's: the plugin drops it quietly.
  await page.clock.fastForward(3100)
  await page.getByRole('button', { name: 'Boek' }).click()
  // The booking waits for the email's first try, here to a mail server that doesn't exist.
  await expect(page.getByRole('status')).toHaveText('Kijk in je e-mail: bevestig je afspraak met de link die we je stuurden. Pas dan staat de tijd voor je vast.', { timeout: 30_000 })
  await expectAccessible(page)
})

test('a visitor joins the waitlist of a full time, and books a free one as before', async ({ page }) => {
  await page.clock.install()
  await page.goto('/book')
  await page.getByLabel('Vestiging').selectOption({ label: 'Zuid' })
  // Tomorrow at 10:00 Zuid is taken (Piet's appointment): it is listed apart, to wait for.
  const full = page.getByRole('group', { name: 'Vol: zet je op de wachtlijst' })
  await expect(full).toBeVisible()
  await expectAccessible(page)
  const waited = full.getByRole('radio', { name: '10:00' }).last()
  await waited.check()
  await expect(page.getByRole('button', { name: 'Op de wachtlijst' })).toBeVisible()
  // A free time chosen again books it, as before.
  await page.getByRole('radio').first().check()
  await expect(page.getByRole('button', { name: 'Boek' })).toBeVisible()
  await waited.check()

  await page.getByLabel('Naam').fill('Bo de Wit')
  await page.getByLabel('E-mail').fill('bo@example.test')
  await page.getByLabel('Ik ga akkoord dat mijn gegevens voor deze afspraak worden gebruikt.').check()
  await page.clock.fastForward(3100)
  const sent = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/api/v1/account/appointments/waitlist'))
  await page.getByRole('button', { name: 'Op de wachtlijst' }).click()
  await sent
  await expect(page.getByRole('status')).toHaveText('Je staat op de wachtlijst. Komt deze tijd vrij, dan mailen we je een link om hem te boeken.')
  // In line, not booked: no time is chosen any more, and the button books again.
  await expect(waited).not.toBeChecked()
  await expect(page.getByRole('button', { name: 'Boek' })).toBeVisible()
  await expectAccessible(page)
})

test('signed in, the account page lists the visitor\'s own orders and keeps their reminders choice', async ({ page }) => {
  await signInAs(page, visitor.email)
  const order = page.getByRole('listitem').filter({ hasText: '2026-900001' })
  await expect(order).toContainText('Verzonden')
  await expect(order).toContainText('€ 17,45')
  await expect(page.getByText('Je hebt geen afspraken gepland.')).toBeVisible()
  const email = page.getByLabel(/Per e-mail/)
  await expect(email).toBeVisible()
  await email.setChecked(!(await email.isChecked()))
  await page.getByRole('button', { name: 'Opslaan' }).click()
  await expect(page.getByText('Je keuze is opgeslagen.')).toBeVisible()
  await expectAccessible(page)

  await page.getByRole('button', { name: 'Uitloggen' }).click()
  await expect(page.getByText('Log in om je bestellingen en afspraken te zien.')).toBeVisible()
})

test('signed in, a visitor cancels their own appointment', async ({ page }) => {
  await signInAs(page, MAX)
  const item = page.getByRole('listitem').filter({ hasText: 'Noord' })
  await expect(item).toHaveCount(1)
  // Nobody else's.
  await expect(page.getByRole('main')).not.toContainText('Zuid')
  await expectAccessible(page)
  await item.getByRole('button', { name: /annuleren/ }).click()
  await expect(page.getByRole('status').filter({ hasText: 'geannuleerd' })).toHaveText('Je afspraak is geannuleerd. Je krijgt een e-mail.')
  await expect(item).toContainText('Geannuleerd')
  await expect(item.getByRole('button')).toHaveCount(0)
})
