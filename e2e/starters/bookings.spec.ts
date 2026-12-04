import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { expectAccessible } from '@shadestack/e2e/a11y'
import { signIn } from '@shadestack/e2e/helpers'
import { PREVIEW_FILE } from '@shadestack/e2e/site-paths'

/*
 * The bookings starter (starters/bookings), built against SHADE's test instance with the appointments plugin's site
 * tests' content (starters.config.ts): opening hours every day with the locations Noord and Zuid, Piet's appointment at
 * Zuid and Max's at Noord. The site is in Dutch. Its pages use only the appointments plugin's client package and SHADE's
 * accounts, never the website plugin.
 */

const { api, admin, visitor } = JSON.parse(readFileSync(PREVIEW_FILE, 'utf8')) as { api: string, admin: { email: string, password: string }, visitor: { email: string, password: string } }
/** The appointments plugin's site content's newcomer, with an appointment at Noord and Ann's password. */
const MAX = 'max@voorbeeld.test'

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage()
  await signIn(page, admin.email, admin.password, { at: api })
  // The live free times are the appointments plugin's optional realtime capability, which an admin switches on.
  expect((await page.request.put(`${api}/api/packages/capabilities/appointments/realtime`, { data: { on: true } })).ok()).toBe(true)
  await page.close()
})

/** Signs in on the account page, as the person would. */
async function signInAs(page: Page, email: string) {
  await page.goto('/account')
  await expect(page.getByText('Log in om je afspraken te zien.')).toBeVisible()
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Wachtwoord').fill(visitor.password)
  await page.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByText('Ingelogd als')).toBeVisible()
}

test('a visitor pages through the free times and books one, and is asked to confirm it by email', async ({ page }) => {
  // The page's clock, so the time a person takes to fill in the form passes at once.
  await page.clock.install()
  await page.goto('/')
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
  await page.goto('/')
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

test('signed in, the account page lists the visitor\'s own appointments and keeps their reminders choice', async ({ page }) => {
  await signInAs(page, visitor.email)
  // Ann has booked nothing, and the shop's orders are another starter's.
  await expect(page.getByText('Je hebt geen afspraken gepland.')).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText('bestellingen')
  const email = page.getByLabel(/Per e-mail/)
  await expect(email).toBeVisible()
  await email.setChecked(!(await email.isChecked()))
  await page.getByRole('button', { name: 'Opslaan' }).click()
  await expect(page.getByText('Je keuze is opgeslagen.')).toBeVisible()
  await expectAccessible(page)

  await page.getByRole('button', { name: 'Uitloggen' }).click()
  await expect(page.getByText('Log in om je afspraken te zien.')).toBeVisible()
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
