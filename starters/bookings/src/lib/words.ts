/*
 * The site's own words, in English and Dutch: SHADE gives the services, the locations and the business's consent
 * text in the site's language; everything else a page says is here. Another language is one
 * more entry. Browser-safe, no SHADE package needed: the pages' scripts get these words from the page.
 */

const EN = {
  siteName: 'Voorbeeld',
  skip: 'Skip to the content',
  menu: 'Menu',
  book: 'Book',
  account: 'Account',
  loading: 'Loading…',
  saving: 'Saving…',
  details: 'Your details',
  fullName: 'Name',
  email: 'Email',
  phone: 'Phone (optional)',
  bookTitle: 'Book an appointment',
  location: 'Location',
  chooseLocation: 'Choose a location',
  service: 'Service',
  times: 'Free times',
  earlier: 'Earlier',
  later: 'Later',
  noTimes: 'No free times in these days.',
  note: 'Anything we should know (optional)',
  bookButton: 'Book',
  chooseTime: 'Choose a time first.',
  booking: 'Booking…',
  booked: 'Check your email: confirm your appointment with the link we sent you. Only then is the time yours.',
  fullTimes: 'Full: join the waitlist',
  waitButton: 'Join the waitlist',
  joining: 'Joining the waitlist…',
  waiting: 'You are on the waitlist. If this time comes free, we email you a link to book it.',
  live: 'Free times update as others book.',
  accountTitle: 'Your account',
  signInIntro: 'Sign in to see your appointments.',
  password: 'Password',
  signIn: 'Sign in',
  signingIn: 'Signing in…',
  signInRefused: 'That email address and password do not match.',
  signedInAs: 'Signed in as {name}',
  signOut: 'Sign out',
  myAppointments: 'Your appointments',
  noAppointments: 'You have no appointments coming up.',
  cancel: 'Cancel',
  cancelAppointment: 'Cancel the appointment on {date}',
  cancelled: 'Cancelled',
  cancelledNow: 'Your appointment is cancelled. You will get an email.',
  reminders: 'Reminders',
  remindersIntro: 'How we remind you of an appointment.',
  method: { email: 'By email' } as Record<string, string>,
  notReady: '(not available yet: by email instead)',
  saveReminders: 'Save',
  remindersSaved: 'Your choice is saved.',
  noScript: 'This part of the page needs JavaScript.',
  errors: {
    'appointments.errors.timeTaken': 'This time is no longer free. Choose another.',
    'appointments.errors.cannotBook': 'This time cannot be booked. Choose another.',
    'appointments.errors.fullyBooked': 'This time is fully booked. Choose another.',
    'appointments.errors.timeFree': 'This time has come free: book it instead.',
    'api.errors.maintenance': 'We are doing maintenance. Please try again in a few minutes.'
  } as Record<string, string>,
  checkFields: 'Something is missing or not right. Check the fields marked below.',
  conflict: 'Something changed in the meantime. Check what is shown and try again.',
  signInFirst: 'Sign in first.',
  busy: 'That was a lot of tries in a short time. Please wait a minute and try again.',
  offline: 'We could not reach the site. Check your connection and try again.',
  failed: 'That did not work. Please try again later.'
}

export type Words = typeof EN

const NL: Words = {
  siteName: 'Voorbeeld',
  skip: 'Naar de inhoud',
  menu: 'Menu',
  book: 'Afspraak',
  account: 'Account',
  loading: 'Bezig met laden…',
  saving: 'Bezig met opslaan…',
  details: 'Je gegevens',
  fullName: 'Naam',
  email: 'E-mail',
  phone: 'Telefoon (niet verplicht)',
  bookTitle: 'Maak een afspraak',
  location: 'Vestiging',
  chooseLocation: 'Kies een vestiging',
  service: 'Behandeling',
  times: 'Vrije tijden',
  earlier: 'Eerder',
  later: 'Later',
  noTimes: 'Geen vrije tijden in deze dagen.',
  note: 'Wat we moeten weten (niet verplicht)',
  bookButton: 'Boek',
  chooseTime: 'Kies eerst een tijd.',
  booking: 'Bezig met boeken…',
  booked: 'Kijk in je e-mail: bevestig je afspraak met de link die we je stuurden. Pas dan staat de tijd voor je vast.',
  fullTimes: 'Vol: zet je op de wachtlijst',
  waitButton: 'Op de wachtlijst',
  joining: 'Bezig met aanmelden…',
  waiting: 'Je staat op de wachtlijst. Komt deze tijd vrij, dan mailen we je een link om hem te boeken.',
  live: 'De vrije tijden veranderen mee als anderen boeken.',
  accountTitle: 'Je account',
  signInIntro: 'Log in om je afspraken te zien.',
  password: 'Wachtwoord',
  signIn: 'Inloggen',
  signingIn: 'Bezig met inloggen…',
  signInRefused: 'Dit e-mailadres en wachtwoord horen niet bij elkaar.',
  signedInAs: 'Ingelogd als {name}',
  signOut: 'Uitloggen',
  myAppointments: 'Je afspraken',
  noAppointments: 'Je hebt geen afspraken gepland.',
  cancel: 'Annuleren',
  cancelAppointment: 'De afspraak op {date} annuleren',
  cancelled: 'Geannuleerd',
  cancelledNow: 'Je afspraak is geannuleerd. Je krijgt een e-mail.',
  reminders: 'Herinneringen',
  remindersIntro: 'Hoe we je aan een afspraak herinneren.',
  method: { email: 'Per e-mail' },
  notReady: '(nog niet beschikbaar: per e-mail)',
  saveReminders: 'Opslaan',
  remindersSaved: 'Je keuze is opgeslagen.',
  noScript: 'Dit deel van de pagina heeft JavaScript nodig.',
  errors: {
    'appointments.errors.timeTaken': 'Deze tijd is niet meer vrij. Kies een andere.',
    'appointments.errors.cannotBook': 'Deze tijd kan niet geboekt worden. Kies een andere.',
    'appointments.errors.fullyBooked': 'Deze tijd is volgeboekt. Kies een andere.',
    'appointments.errors.timeFree': 'Deze tijd is vrijgekomen: boek hem gewoon.',
    'api.errors.maintenance': 'We zijn bezig met onderhoud. Probeer het over een paar minuten opnieuw.'
  },
  checkFields: 'Er ontbreekt iets of er klopt iets niet. Kijk bij de velden hieronder.',
  conflict: 'Er is intussen iets veranderd. Kijk wat er nu staat en probeer het opnieuw.',
  signInFirst: 'Log eerst in.',
  busy: 'Dat waren veel pogingen in korte tijd. Wacht een minuut en probeer het opnieuw.',
  offline: 'We konden de site niet bereiken. Controleer je verbinding en probeer het opnieuw.',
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
