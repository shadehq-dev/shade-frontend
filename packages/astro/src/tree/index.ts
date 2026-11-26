// `@shadestack/astro/tree`: the new website editor's pages in Astro (decision 0016), on `@shadestack/render`.
import ShadeHead from './ShadeHead.astro'
import ShadeNodes from './ShadeNodes.astro'
import ShadeTree from './ShadeTree.astro'

export { ShadeHead, ShadeNodes, ShadeTree }
export type { CodeComponents } from './code.ts'
export { applyCacheHeaders, type AstroResponseContext } from './cache.ts'
export type { AccountApi } from '@shadestack/client/render'
export { headData, resolvePage, sitemapXml } from '@shadestack/render'
