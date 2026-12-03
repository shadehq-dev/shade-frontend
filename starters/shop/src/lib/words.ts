/*
 * The site's own words, in English and Dutch: SHADE gives the products, the amounts, the countries and the shop's
 * terms in the site's language; everything else a page says is here. Another language is one
 * more entry. Browser-safe, no SHADE package needed: the pages' scripts get these words from the page.
 */

const EN = {
  siteName: 'Voorbeeld',
  skip: 'Skip to the content',
  menu: 'Menu',
  shop: 'Shop',
  cart: 'Cart',
  account: 'Account',
  shopTitle: 'Shop',
  shopIntro: 'Things we make, sent to your door.',
  noProducts: 'Nothing in the shop yet.',
  options: 'choose from {count}',
  notFound: 'This product is not in the shop.',
  variant: 'Choose',
  quantity: 'Quantity',
  addToCart: 'Add to cart',
  adding: 'Adding…',
  added: 'Added to your cart.',
  viewCart: 'View your cart',
  soldOut: 'sold out',
  low: 'only a few left',
  was: 'was {price}',
  cartTitle: 'Your cart',
  loading: 'Loading…',
  saving: 'Saving…',
  empty: 'Your cart is empty.',
  product: 'Product',
  amount: 'Amount',
  remove: 'Remove',
  removeLine: 'Remove {title}',
  quantityOf: 'Quantity of {title}',
  subtotal: 'Subtotal',
  shipping: 'Shipping',
  total: 'Total',
  vatOf: 'Of which VAT {rate}',
  reverseCharge: 'VAT reverse-charged',
  code: 'Discount code',
  applyCode: 'Apply',
  codeApplied: 'The code is applied.',
  details: 'Your details',
  fullName: 'Name',
  email: 'Email',
  street: 'Street',
  houseNumber: 'House number',
  postalCode: 'Postcode',
  city: 'Town or city',
  country: 'Country',
  checkout: 'Check out',
  checkingOut: 'Placing your order…',
  toPayment: 'Taking you to the payment page…',
  orderTitle: 'Your order',
  orderNumber: 'Order number {number}',
  noOrder: 'We could not find your order in this browser. Its confirmation is in your email.',
  sentWith: 'Sent with {carrier}, tracking number',
  status: {
    'awaiting-approval': 'Your order is waiting for approval.',
    'pending': 'Your payment is being processed…',
    'paid': 'Thank you, your order is paid.',
    'failed': 'The payment did not go through. Please order again.',
    'expired': 'The payment was not finished in time. Please order again.',
    'fulfilled': 'Your order is on its way.',
    'cancelled': 'Your order is cancelled.',
    'refunded': 'Your order is refunded.'
  } as Record<string, string>,
  accountTitle: 'Your account',
  signInIntro: 'Sign in to see your orders.',
  password: 'Password',
  signIn: 'Sign in',
  signingIn: 'Signing in…',
  signInRefused: 'That email address and password do not match.',
  signedInAs: 'Signed in as {name}',
  signOut: 'Sign out',
  myOrders: 'Your orders',
  noOrders: 'You have no orders yet.',
  placedOn: 'Placed on {date}',
  orderStatus: {
    'awaiting-approval': 'Waiting for approval',
    'pending': 'Waiting for payment',
    'paid': 'Paid',
    'failed': 'Payment failed',
    'expired': 'Not paid in time',
    'fulfilled': 'Sent',
    'cancelled': 'Cancelled',
    'refunded': 'Refunded'
  } as Record<string, string>,
  noScript: 'This part of the page needs JavaScript.',
  errors: {
    'commerce.errors.tooManyUnpaid': 'You have orders waiting for payment. Pay one of them, or wait until they lapse, before ordering again.',
    'api.errors.maintenance': 'We are doing maintenance. Please try again in a few minutes.'
  } as Record<string, string>,
  checkFields: 'Something is missing or not right. Check the fields marked below.',
  conflict: 'Something changed in the meantime. Check what is shown and try again.',
  signInFirst: 'Sign in first.',
  busy: 'That was a lot of tries in a short time. Please wait a minute and try again.',
  offline: 'We could not reach the shop. Check your connection and try again.',
  failed: 'That did not work. Please try again later.'
}

export type Words = typeof EN

const NL: Words = {
  siteName: 'Voorbeeld',
  skip: 'Naar de inhoud',
  menu: 'Menu',
  shop: 'Winkel',
  cart: 'Winkelwagen',
  account: 'Account',
  shopTitle: 'Winkel',
  shopIntro: 'Wat we maken, bij je thuisbezorgd.',
  noProducts: 'Nog niets in de winkel.',
  options: 'kies uit {count}',
  notFound: 'Dit product is niet in de winkel.',
  variant: 'Kies',
  quantity: 'Aantal',
  addToCart: 'In winkelwagen',
  adding: 'Bezig met toevoegen…',
  added: 'Toegevoegd aan je winkelwagen.',
  viewCart: 'Naar je winkelwagen',
  soldOut: 'uitverkocht',
  low: 'nog maar een paar',
  was: 'was {price}',
  cartTitle: 'Je winkelwagen',
  loading: 'Bezig met laden…',
  saving: 'Bezig met opslaan…',
  empty: 'Je winkelwagen is leeg.',
  product: 'Product',
  amount: 'Bedrag',
  remove: 'Weghalen',
  removeLine: '{title} weghalen',
  quantityOf: 'Aantal van {title}',
  subtotal: 'Subtotaal',
  shipping: 'Verzending',
  total: 'Totaal',
  vatOf: 'Waarvan btw {rate}',
  reverseCharge: 'Btw verlegd',
  code: 'Kortingscode',
  applyCode: 'Toepassen',
  codeApplied: 'De code is toegepast.',
  details: 'Je gegevens',
  fullName: 'Naam',
  email: 'E-mail',
  street: 'Straat',
  houseNumber: 'Huisnummer',
  postalCode: 'Postcode',
  city: 'Plaats',
  country: 'Land',
  checkout: 'Afrekenen',
  checkingOut: 'Bezig met bestellen…',
  toPayment: 'Op weg naar de betaalpagina…',
  orderTitle: 'Je bestelling',
  orderNumber: 'Bestelnummer {number}',
  noOrder: 'We konden je bestelling niet vinden in deze browser. De bevestiging staat in je e-mail.',
  sentWith: 'Verzonden met {carrier}, trackingnummer',
  status: {
    'awaiting-approval': 'Je bestelling wacht op goedkeuring.',
    'pending': 'Je betaling wordt verwerkt…',
    'paid': 'Bedankt, je bestelling is betaald.',
    'failed': 'De betaling is niet gelukt. Bestel opnieuw.',
    'expired': 'De betaling is niet op tijd afgerond. Bestel opnieuw.',
    'fulfilled': 'Je bestelling is onderweg.',
    'cancelled': 'Je bestelling is geannuleerd.',
    'refunded': 'Je bestelling is terugbetaald.'
  },
  accountTitle: 'Je account',
  signInIntro: 'Log in om je bestellingen te zien.',
  password: 'Wachtwoord',
  signIn: 'Inloggen',
  signingIn: 'Bezig met inloggen…',
  signInRefused: 'Dit e-mailadres en wachtwoord horen niet bij elkaar.',
  signedInAs: 'Ingelogd als {name}',
  signOut: 'Uitloggen',
  myOrders: 'Je bestellingen',
  noOrders: 'Je hebt nog geen bestellingen.',
  placedOn: 'Besteld op {date}',
  orderStatus: {
    'awaiting-approval': 'Wacht op goedkeuring',
    'pending': 'Wacht op betaling',
    'paid': 'Betaald',
    'failed': 'Betaling mislukt',
    'expired': 'Niet op tijd betaald',
    'fulfilled': 'Verzonden',
    'cancelled': 'Geannuleerd',
    'refunded': 'Terugbetaald'
  },
  noScript: 'Dit deel van de pagina heeft JavaScript nodig.',
  errors: {
    'commerce.errors.tooManyUnpaid': 'Je hebt bestellingen die op betaling wachten. Betaal er een, of wacht tot ze vervallen, voor je opnieuw bestelt.',
    'api.errors.maintenance': 'We zijn bezig met onderhoud. Probeer het over een paar minuten opnieuw.'
  },
  checkFields: 'Er ontbreekt iets of er klopt iets niet. Kijk bij de velden hieronder.',
  conflict: 'Er is intussen iets veranderd. Kijk wat er nu staat en probeer het opnieuw.',
  signInFirst: 'Log eerst in.',
  busy: 'Dat waren veel pogingen in korte tijd. Wacht een minuut en probeer het opnieuw.',
  offline: 'We konden de winkel niet bereiken. Controleer je verbinding en probeer het opnieuw.',
  failed: 'Dat is niet gelukt. Probeer het later opnieuw.'
}

const WORDS: Record<string, Words> = { en: EN, nl: NL }

/** The words in `language` (`nl-BE` takes `nl`), else English. */
export function wordsIn(language: string): Words {
  return WORDS[language] ?? WORDS[language.split('-')[0]!] ?? EN
}

/** `{name}` in a text replaced by its value. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole))
}

/**
 * What a failed action means to a visitor, from a store's error: the words for SHADE's message key when the site
 * has them (`commerce.errors.tooManyUnpaid`), else by the answer's status. No answer at all (status null or 0) is the
 * network.
 */
export function problemText(words: Words, error: { status: number | null, code: string | null, key: string | null }): string {
  if (error.key && Object.hasOwn(words.errors, error.key)) return words.errors[error.key]!
  const { status } = error
  if (!status) return words.offline
  if (status === 429) return words.busy
  if (status === 401) return words.signInFirst
  if (status === 409) return words.conflict
  if (status === 400 || status === 422) return words.checkFields
  if (status === 503) return words.errors['api.errors.maintenance']!
  return words.failed
}
