/**
 * `@shadestack/render/island`: the client islands' runtime alone, for the browser (decision 0016): an island's state,
 * view and actions (`createIsland`), its events (`listenIsland`), and the checks every renderer makes before it
 * writes an element. Next's, Nuxt's and SvelteKit's island components import it instead of `@shadestack/render`, so a
 * page's browser bundle carries neither the resolver, the sanitiser nor the tree's schemas (`island-entry.test.ts`
 * holds it to that, and to a size).
 */
export { connectIsland, createIsland, listenForChanges, listenIsland, reportIslandError, searchPagefind, type EventDetails, type Island, type IslandError, type IslandOptions, type SearchResult } from './island.ts'
export { deferredIslands, SERVER_ISLAND_PARAMETER, SERVER_ISLAND_ROUTE } from './defer.ts'
export { issueText, reportRenderIssues } from './issues.ts'
export { isIconSvg, isScriptJson, isVoidTag, isWritableTag, writableAttributes } from './names.ts'
export { CODE_TAG, ICON_TAG, ISLAND_TAG, SHADE_ELEMENT_TAGS, WIDGET_TAGS } from './resolved.ts'
export type { AttributeValues, ClientIslandData, ResolvedClientIsland, ResolvedCode, ResolvedElement, ResolvedNode, ResolvedServerIsland, ResolvedText } from './resolved.ts'
