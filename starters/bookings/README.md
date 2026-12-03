# SHADE starter: bookings (Astro)

A site for a business that takes appointments: booking a free time that updates while the visitor looks, a waitlist
for the times that are full, and an account page where visitors see and cancel their own appointments and choose how
they are reminded. It is built on the appointments plugin's client package (`@shadestack/appointments-client`), plain
HTML and a small script per page. The website plugin is not used, and the pages read nothing from SHADE on the server.
Shade Desk copies it into a new site's folder; you can copy it by hand too. The other starters are in `..`;
`shop-and-booking/` is this one and `shop/` together on one site. The guide for every framework:
[Sites in other frameworks](https://docs.shadehq.dev/developers/frameworks).

## Run it

1. In SHADE, install and switch on the appointments plugin. Switch on its optional capabilities you use: *accounts*, so
   visitors see their own appointments, and *realtime*, so the free times update while a visitor looks. Set the opening
   hours (and locations or services, if the business has them).
2. Copy `.env.example` to `.env`. Set `SHADE_API_URL`, `SHADE_ACCOUNT_URL` (below) and `SITE_LANGUAGE` (`en` or `nl`).
3. `pnpm install`, then `pnpm dev`, and open <http://localhost:4321>.

`pnpm build` writes a Node server to `dist/` (`node dist/server/entry.mjs`) and needs no SHADE. `pnpm test` runs the
starter's own tests (`node --test`). Inside SHADE's repository the starter uses the package from the repository
(`workspace:*`); outside it, depend on the published `@shadestack/appointments-client`.

**One domain.** Booking and the account page run in the visitor's browser and call SHADE's account API
(`/api/v1/account/*`) with the visitor's cookies. In production, put this site and that path on one domain (a proxy
sends `/api/v1/account/*` to SHADE) and set `SHADE_ACCOUNT_URL` to the site's own address, so the session cookie is
first-party. SHADE's *Site URL* setting must be this site's address: SHADE answers account routes for that origin only.

## How it works

- `src/pages/index.astro`: booking (`createBooking({ live: true })`): the free times a fortnight at a time, grouped per
  day, for the location and service chosen. While the page is open, a time someone else takes goes away (the plugin's
  socket). Booking sends SHADE's spam fields and, when the business asks for it, the consent text; the time is the
  visitor's only once they follow the link in the email they get. The times that are full are listed apart; choosing
  one turns the button into *Join the waitlist* (`joinWaitlist`), and the first in line is emailed when it comes free.
- `src/pages/account.astro`: signing in with SHADE's accounts (`POST /api/v1/account/sign-in`), then the visitor's
  appointments from today on, which they can cancel (`createMyAppointments`), and how reminders reach them
  (`createReminderChoice`). Appointments placed with the account's email address are theirs, as a guest too.
- `src/layouts/Layout.astro`: the shell, the menu and the styles. Each page's status messages are in a live region
  (`role="status"`), so screen readers read out what happened.
- `src/lib/words.ts`: the site's own words in English and Dutch (SHADE gives the services, the locations and the
  consent text in the site's language), and `problemText`, the words for a failed action, by SHADE's message key
  (`appointments.errors.timeTaken`) or its status.
- `src/lib/waitlist.ts`: the full times per day (`fullByDay`) and whether the time chosen is full (`isFull`).
- `src/lib/dom.ts`: `h` and `show`, which the pages' scripts draw with (text is always text, never HTML).

## What to change

- The name, menu and styles in `Layout.astro`, and the texts in `src/lib/words.ts`: they are the client's.
- More languages: one more entry in `words.ts`.
- The services, locations and opening hours: they are the appointments plugin's settings in SHADE.
