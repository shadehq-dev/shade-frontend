# SHADE's frontend kit

The kit's packages share one version line (decision 0020 point 5 in `shadehq-dev/shade`); each release here says which
SHADE versions it works with. The adapters (`next`, `nuxt`, `sveltekit`) keep changelogs of their own in their folders.

## 0.1.0

Not released yet.

- Works with SHADE `^0.1.0`.
- Trimmed before the first release (26 November 2026): `@shadestack/astro` has no root entry and no `./site/*` or
  `./tree/*` file keys (use `./site` and `./tree`); `PowChallenge` (`@shadestack/client/challenge`), `TriggerOn`
  (`@shadestack/interactions`), `isLive` (`@shadestack/render`) and `SEARCH_RESULT_FIELDS` (`@shadestack/tree`) are gone,
  and 25 names that only their own file used are no longer exported by it.
- The entries of `@shadestack/expressions`, `@shadestack/styles` and `@shadestack/tree` are named lists, not `export *`
  (26 November 2026): each gives what something outside the package imports or the docs name, and 24, 38 and 46 names
  that only the package's own files used are no longer exported (`@shadestack/expressions/evaluation` loses two).
  `@shadestack/styles/testing` (`px`, `num`, `hex`, `keyword`, `ref`, `OBJECT_MEMBERS`) and `@shadestack/tree/testing`
  (`TAGS`) are new: they hold what only tests use, and leave the main entries. `@shadestack/tree` no longer re-exports
  `safeUrl`, `NEVER_SCHEMES`, `MAX_URL` and `SITE_ONLY`; they stay in `@shadestack/expressions`.
- `PublishedSeo.structuredData` (`@shadestack/render`): a page's own structured data (JSON-LD objects) for `headData`; the Astro,
  Next, Nuxt and SvelteKit starters write it in the page's head (25 November 2026).
- The kit's first version line: `@shadestack/client`, `astro`, `cloudflare`, `tree`, `expressions`, `styles`, `render`,
  `interactions` and `a11y` at 0.1.0, moved from `shadehq-dev/shade` with the starters (24 November 2026).
