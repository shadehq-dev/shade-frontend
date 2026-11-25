/**
 * `@shadestack/render/testing`: what only tests use. `pageHtml` renders a resolved page's nodes as the whole HTML body
 * (the website plugin's starter tests), `deferredIslands` lists the sealed tokens of a page's deferred server islands
 * (the client's and the site's tests; the framework packages' own code takes it from `@shadestack/render/island`), and
 * `INTERACTION_ATTRIBUTE` is the attribute the Astro package's test checks against the interactions runtime's copy.
 * Nothing here is for a site or a plugin; the names that are, come from `@shadestack/render`.
 */
export { INTERACTION_ATTRIBUTE } from './resolver.ts'
export { deferredIslands } from './defer.ts'
export { pageHtml } from './page.ts'
