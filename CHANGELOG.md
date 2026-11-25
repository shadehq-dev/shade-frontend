# SHADE's frontend kit

The kit's packages share one version line (decision 0020 point 5 in `shadehq-dev/shade`); each release here says which
SHADE versions it works with. The adapters (`next`, `nuxt`, `sveltekit`) keep changelogs of their own in their folders.

## 0.1.0

Not released yet.

- Works with SHADE `^0.1.0`.
- `PublishedSeo.structuredData` (`@shadestack/render`): a page's own structured data (JSON-LD objects) for `headData`; the Astro,
  Next, Nuxt and SvelteKit starters write it in the page's head (25 November 2026).
- The kit's first version line: `@shadestack/client`, `astro`, `cloudflare`, `tree`, `expressions`, `styles`, `render`,
  `interactions` and `a11y` at 0.1.0, moved from `shadehq-dev/shade` with the starters (24 November 2026).
