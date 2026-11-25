<script lang="ts">
  /** A page made in SHADE: its header, the page, its footer and their interactions (`pageData`). */
  import { headData, ShadeTree, type RenderResult } from '@shadestack/sveltekit'
  import { isScriptJson } from '@shadestack/render/island'
  import type { PublishedSeo } from '@shadestack/client/render'

  interface Props {
    page: {
      seo: { title: string, description?: string | null | undefined, noindex?: boolean | undefined, structuredData?: PublishedSeo['structuredData'] }
      hiddenTitle: string | null
      result: RenderResult
      header: RenderResult | null
      footer: RenderResult | null
      interactions: unknown
    }
  }

  let { page }: Props = $props()

  // The page's structured data (JSON-LD), checked and escaped by `headData`; Svelte would escape a script's text.
  const jsonLd = $derived((headData({ title: page.seo.title, structuredData: page.seo.structuredData ?? [] }).jsonLd ?? []).filter(isScriptJson).map(json => `<script type="application/ld+json">${json}<\/script>`))
</script>

<svelte:head>
  <title>{page.seo.title}</title>
  {#if page.seo.description}<meta name="description" content={page.seo.description} />{/if}
  {#if page.seo.noindex}<meta name="robots" content="noindex, nofollow" />{/if}
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {#each jsonLd as script, index (index)}{@html script}{/each}
</svelte:head>

{#if page.header}<ShadeTree result={page.header} />{/if}
<main id="content">
  {#if page.hiddenTitle}<h1 class="shade-visually-hidden">{page.hiddenTitle}</h1>{/if}
  <ShadeTree result={page.result} interactions={page.interactions} />
</main>
{#if page.footer}<ShadeTree result={page.footer} />{/if}
