/**
 * `@shadestack/render`: the website editor's rendering core (decision 0016, editor plan B4). Framework-free; the
 * framework packages (`@shadestack/astro`, `@shadestack/next`, `@shadestack/nuxt`, `@shadestack/sveltekit`) render what it
 * gives with their own components.
 *
 * - `resolvePage(input)`: a stored tree (`@shadestack/tree`), its components, the page's entry, the site, the visitor's
 *   projection (server islands only), the data sources' items and the language in; a resolved tree of plain elements,
 *   the client islands' data, the style classes used and the issues out (resolve.ts, resolved.ts).
 * - `renderServerIsland(payload, { visitor })`: a deferred server island for one request, its payload read with
 *   `serverIslandPayload(result, key)` (never part of the result's data); `cacheHeaders(result)` for a page that is
 *   the visitor's own (`personal`). Outside Astro, `sealServerIslands(result, secret)` seals each payload into its
 *   placeholder for a static page and `openServerIsland(token, secret)` opens it on the site's own route.
 * - `createIsland(data)`, `listenIsland(root, island)`: the client islands' runtime: state, view, events and actions;
 *   `@shadestack/render/island` is that runtime alone, for the browser.
 * - `sanitizeEmbed(html)`: a raw HTML embed as elements, from a strict allow-list.
 * - `headData(input)`: title, description, canonical, hreflang, Open Graph and structured data (JSON-LD), checked,
 *   for each framework's head API; `sitemapXml(entries)` for a sitemap.
 * - SHADE's accessible widgets (`shade:dialog`, `shade:tabs`…): their interfaces are `WIDGETS` in `@shadestack/tree`, their
 *   behaviour is `@shadestack/render/dom`'s `defineWidgets()`.
 * - `pageSources(tree, components)`: the data sources to fetch before rendering.
 * - `toHtml`: the core's own HTML (`pageHtml`, the whole page's, is in `@shadestack/render/testing`), which the
 *   conformance suite (`@shadestack/render/conformance`) holds every renderer to. Link `@shadestack/render/render.css` once.
 * - The content API's page shapes the website plugin gives (`PublishedPage`, `PublishedLayout`, `PublishedPart`,
 *   `PublishedComponent`, `PublishedSeo`, `PublishedTheme`) with `sourceItemValue` for a data source's items (alone,
 *   for the plugin that gives them: `@shadestack/render/published`), and the theme as CSS (`themeToCss`, `fontFacesCss`).
 */
/*
 * Exactly the names something outside this package imports through this entry point, the docs name, or that sit in the
 * signature of such a name (step 4 of the inventory refactor, batch F3). A name nothing outside imports stays out of
 * this list, and a new import from outside the package adds its line here. What only tests use is in
 * `@shadestack/render/testing`.
 */
export {
  CODE_TAG,
  ICON_TAG,
  ISLAND_TAG,
  SHADE_ELEMENT_TAGS,
  WIDGET_TAGS,
  type AttributeValues,
  type ClientIslandData,
  type LiveAttribute,
  type LiveValue,
  type ResolvedClientIsland,
  type ResolvedCode,
  type ResolvedElement,
  type ResolvedIcon,
  type ResolvedNode,
  type ResolvedServerIsland,
  type ResolvedText,
  type RuntimeSettings,
  type ServerIslandPayload,
  type StateType,
  type StaticValue,
  type TemplateAction,
  type TemplateElement,
  type TemplateEvent,
  type TemplateNode,
  type TemplateValue
} from './resolved.ts'
export { accountLink, accountStep, type AccountAnswer, type SignedInAccount } from './account.ts'
export { RENDER_LIMITS, RenderLimitError, type RenderBudget } from './limits.ts'
export { MEDIA_FILE_SCHEMES, type MediaFile, type MediaResolver } from './attributes.ts'
export { toHtml, type HtmlOptions } from './html.ts'
export { isIconSvg, isScriptJson, isVoidTag, isWritableTag, VOID_TAGS, writableAttributes } from './names.ts'
export { issueText, reportRenderIssues } from './issues.ts'
export { richTextNodes, type RichTextMode, type RichTextOptions } from './richtext.ts'
export { boundProperty } from './properties.ts'
export { tokenize, type Token } from './tokenize.ts'
export { sanitizeEmbed, type SanitizeOptions, type SanitizeResult } from './sanitize.ts'
export {
  accountApiBase,
  connectIsland,
  createIsland,
  listenForChanges,
  listenIsland,
  reportIslandError,
  searchPagefind,
  type EventDetails,
  type Island,
  type IslandError,
  type IslandOptions,
  type SearchResult
} from './island.ts'
export { islandDataScript } from './island-script.ts'
export { MODE_ATTRIBUTE, MODE_SCRIPT, MODE_STORAGE_KEY, startingMode } from './mode.ts'
export { type RenderWords } from './widgets.ts'
export { navigationFoldCss } from './navigation-fold.ts'
export {
  cacheHeaders,
  renderServerIsland,
  resolvePage,
  serverIslandPayload,
  type EmbedConsentCategory,
  type LibraryComponent,
  type RenderInput,
  type RenderIssue,
  type RenderIssueCode,
  type RenderResult,
  type ServerIslandInput
} from './resolve.ts'
export { visitorValue } from './resolver.ts'
export { headData, type HeadData, type HeadInput, type HeadLink, type HeadMeta } from './head.ts'
export { pageSources, sourceKey } from './sources.ts'
export { sitemapXml, type SitemapEntry } from './sitemap.ts'
export { hasMainHeading, initialView, scriptJson } from './page.ts'
export { SERVER_ISLAND_PARAMETER, SERVER_ISLAND_ROUTE, SERVER_ISLAND_TOKEN_LIMIT } from './defer.ts'
export { MIN_ISLAND_SECRET, openServerIsland, sealServerIslands, SERVER_ISLAND_MAX_AGE } from './seal.ts'
export {
  sourceItemValue,
  type PageMedia,
  type PublishedComponent,
  type PublishedLayout,
  type PublishedPage,
  type PublishedPart,
  type PublishedSeo,
  type PublishedTheme
} from './published.ts'
export { fontFacesCss, themeToCss, type FontFace, type ThemeInput } from '@shadestack/styles'
