import { SHADE_ACCOUNT_URL, SHADE_API_TOKEN, SHADE_API_URL, SITE_LANGUAGE } from 'astro:env/server'
import { createShadeClient } from '@shadestack/client'
import { wordsIn } from './words.ts'

/*
 * The pages' server side: SHADE's read client with the site's read token (the list of products), the address the
 * visitor's browser calls SHADE's account API at, and the site's language and words.
 */

/** SHADE's read client (`/api/v1/content`), on the server only. */
export const shade = createShadeClient({ baseUrl: SHADE_API_URL, token: SHADE_API_TOKEN })

/** Where the browser calls SHADE's account API: SHADE_ACCOUNT_URL, else SHADE's own address. */
export const accountUrl = (SHADE_ACCOUNT_URL || SHADE_API_URL).replace(/\/+$/, '')

/** The site's language: two letters, as the shop and the bookings take it (`nl`). */
export const language = SITE_LANGUAGE.split('-')[0]!.toLowerCase()

export const words = wordsIn(language)
