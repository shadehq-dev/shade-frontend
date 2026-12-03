import { SHADE_ACCOUNT_URL, SHADE_API_URL, SITE_LANGUAGE } from 'astro:env/server'
import { wordsIn } from './words.ts'

/*
 * The pages' server side: the address the visitor's browser calls SHADE's account API at, and the site's language and
 * words. The pages read nothing from SHADE on the server: the free times come from the browser, through the
 * appointments plugin's client package.
 */

/** Where the browser calls SHADE's account API: SHADE_ACCOUNT_URL, else SHADE's own address. */
export const accountUrl = (SHADE_ACCOUNT_URL || SHADE_API_URL).replace(/\/+$/, '')

/** The site's language: two letters, as the bookings take it (`nl`). */
export const language = SITE_LANGUAGE.split('-')[0]!.toLowerCase()

export const words = wordsIn(language)
