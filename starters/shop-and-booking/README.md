# SHADE starter: shop and booking (Astro)

A site for a business that sells things and takes appointments: a shop with product pages, a cart and checkout, an
order page that shows the payment come in, booking a free time, and an account page where visitors see their own
orders and appointments. It is built on the commerce and appointments plugins' client packages
(`@shadestack/commerce-client`, `@shadestack/appointments-client`), plain HTML and a small script per page. The
website plugin is not used. Shade Desk copies it into a new site's folder; you can copy it by hand too. The other
starters are in `..`; the guide for every framework: [Sites in other frameworks](https://docs.shadehq.dev/developers/frameworks).

## Run it

1. In SHADE, install and switch on the payments, commerce and appointments plugins. Under *Plugins*, give the commerce
   plugin's *Order page* the value `order` (where the payment page sends customers back). Switch on the optional
   capabilities you use: *accounts* for both plugins, so visitors see their own orders and appointments, and the
   appointments plugin's *realtime*, so the free times update while a visitor looks. Add products and publish them, and set the
   opening hours (and locations or services, if the business has them).
2. Make a read token (*Settings → API tokens*, scope `read`) for the list of products.
3. Copy `.env.example` to `.env`. Set `SHADE_API_URL` and `SHADE_API_TOKEN`, `SHADE_ACCOUNT_URL` (below) and
   `SITE_LANGUAGE` (`en` or `nl`).
4. `pnpm install`, then `pnpm dev`, and open <http://localhost:4321>.

`pnpm build` writes a Node server to `dist/` (`node dist/server/entry.mjs`). The pages read SHADE when they are asked
for, so a published product shows at once and the build needs no SHADE. `pnpm test` runs the starter's own tests
(`node --test`). Inside SHADE's repository the starter uses the packages from the repository (`workspace:*`); outside
it, depend on the published `@shadestack/client`, `@shadestack/commerce-client` and `@shadestack/appointments-client`.

**One domain.** The cart, checkout, booking and the account page run in the visitor's browser and call SHADE's account
API (`/api/v1/account/*`) with the visitor's cookies. In production, put this site and that path on one domain (a proxy
sends `/api/v1/account/*` to SHADE) and set `SHADE_ACCOUNT_URL` to the site's own address, so the session cookie is
first-party. SHADE's *Site URL* setting must be this site's address: SHADE answers account routes for that origin only.

## How it works

- `src/pages/index.astro`: the shop. On the server, two reads with the read token: the products collection
  (`commerce-products`: titles and slugs) and the shop's product list (`shade.data('commerce.products')`: today's prices,
  reductions included), matched by id.
- `src/pages/products/[slug].astro`: a product, read on the server with `getProduct` (its variants, prices and whether
  each can be bought now), and Add to cart: `createCart().add(sku, quantity)`. The cart lives on SHADE; the browser
  keeps only its id, in local storage under `shade.kept.cart`, the key the shop's own starter components use, so pages
  built in SHADE and these share one cart.
- `src/pages/cart.astro`: the cart (`createCart`): its lines and totals in the site's language, quantities changed in
  place, a discount code (`setCode`), the delivery country (`setDelivery`), and checkout. `checkout(form)` keeps one
  idempotency key per attempt through its retries, so a retry never places a second order, and answers the payment
  page's address. A refused field is marked beside it, and the first one gets the focus.
- `src/pages/order.astro`: where the payment page sends the customer back (`/order?order=<id>`). `createOrderStatus`
  shows the status and, while the order is open (awaiting the shop's approval, or its payment being processed),
  follows it: SHADE's server-sent events, and a check every 30 seconds. Without `?order=` it shows the order this browser placed last (`shade.kept.order`).
- `src/pages/book.astro`: booking (`createBooking({ live: true })`): the free times a fortnight at a time, grouped per
  day, for the location and service chosen. While the page is open, a time someone else takes goes away (the plugin's
  socket). Booking sends SHADE's spam fields and, when the business asks for it, the consent text; the time is the
  visitor's only once they follow the link in the email they get. The times that are full are listed apart; choosing
  one turns the button into *Join the waitlist* (`joinWaitlist`), and the first in line is emailed when it comes free.
- `src/pages/account.astro`: signing in with SHADE's accounts (`POST /api/v1/account/sign-in`), then the visitor's
  orders (`createMyOrders`), their appointments from today on, which they can cancel (`createMyAppointments`), and how
  reminders reach them (`createReminderChoice`). Orders and appointments placed with the account's email address are
  theirs, as a guest too.
- `src/layouts/Layout.astro`: the shell, the menu and the styles. Each page's status messages are in a live region
  (`role="status"`), so screen readers read out what happened.
- `src/lib/words.ts`: the site's own words in English and Dutch (SHADE gives the products, amounts, countries, the
  shop's terms and the consent text in the site's language), and `problemText`, the words for a failed action, by
  SHADE's message key (`commerce.errors.tooManyUnpaid`, `appointments.errors.timeTaken`) or its status.
- `src/lib/waitlist.ts`: the full times per day (`fullByDay`) and whether the time chosen is full (`isFull`).
- `src/lib/dom.ts`: `h` and `show`, which the pages' scripts draw with (text is always text, never HTML).

## What to change

- The name, menu and styles in `Layout.astro`, and the texts in `src/lib/words.ts`: they are the client's.
- More languages: one more entry in `words.ts`. The payment page sends a customer back to `/<language>/order` for a
  language other than SHADE's default, so a site in several languages puts its pages under a language too.
- Product images, categories or descriptions: they are in the products collection the shop page reads.
