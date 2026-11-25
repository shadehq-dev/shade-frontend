/**
 * `@shadestack/client/consent`: the consent banner for every framework (decision 0018 point 6), framework-free.
 * - `consentBannerHtml(categories, words)`: the banner's markup, which the Astro, Next, Nuxt and SvelteKit wrappers
 *   put in a `<div class="shade-consent-root">`; `consentSettingsLinkHtml(words)` the footer's settings link. The words
 *   are the site data's `words.consent`, in the page's language (core's language files): the banner says what it's given.
 * - `consentEmbedHtml(embed, categories, words)`: an outside player or map behind its category's consent, for a page
 *   written by hand (the same markup as the `shade:embed` widget), in the site data's `words.embed`.
 * - `startConsent()`: everything it does in the browser (the stored choice, the buttons, activating what was allowed,
 *   withdrawal, `window.shadeConsent`).
 * - `@shadestack/client/consent.css`: its styles. `@shadestack/client/consent/conformance`: the fixture every wrapper is
 *   held to.
 * - The store and the cookie helpers are the package's own: this entry holds what a site or a wrapper imports.
 */
export { CONSENT_ROOT_CLASS, consentBannerHtml, consentSettingsLinkHtml, type ConsentBannerOptions, type ConsentWords } from './banner.ts'
export { consentEmbedHtml, type ConsentEmbed, type EmbedWords } from './embed.ts'
export { startConsent } from './runtime.ts'
export type { PublishedConsentCategory } from '@shadestack/core/schema'
