# SHADE's frontend kit

The packages a frontend uses to read and show what a SHADE instance holds, in any framework, and the starters that put
them to work. SHADE itself (the API, the admin, core and the plugin SDK) is
[`shadehq-dev/shade`](https://github.com/shadehq-dev/shade); the docs are
[`shadehq-dev/shade-docs`](https://github.com/shadehq-dev/shade-docs).

Free under the Apache License 2.0 (`LICENSE`, `NOTICE`). The name and logo come with one request: `BRAND.md`.

## What is here

| Path | What it is |
| --- | --- |
| `packages/client` | `@shadestack/client`: SHADE's read client for any frontend, with a site's pages, rendering and the theme as CSS (`/render`), the account API (`/account`), consent (`/consent`) and the website editor's canvas (`/canvas`). |
| `packages/astro` | `@shadestack/astro`: the `shade()` integration for Astro, and the components a plugin's site part renders (`/site`). |
| `packages/next`, `nuxt`, `sveltekit` | The adapters for Next.js, Nuxt and SvelteKit, each on a version line of its own. |
| `packages/cloudflare` | `@shadestack/cloudflare`: running a site on Cloudflare's runtime. |
| `packages/tree`, `expressions`, `styles`, `render`, `interactions`, `a11y` | The website editor's packages: the node tree, expressions, styles, the rendering core, interactions and the accessibility checker. |
| `starters/` | Starting sites: one per framework (`astro`, `next`, `nuxt`, `sveltekit`) and by use (`content-site`, `lead-site`, `internal-tool`, `shop`, `bookings`, `shop-and-booking`). |
| `e2e/` | Browser tests of the renderer that need no SHADE instance. |

## Versions

The kit has one version line (in `package.json`, starting at 0.1.0), shared by its packages; the three adapters have
lines of their own inside it. Each release names the SHADE versions it works with (`CHANGELOG.md`): the kit reads only
SHADE's versioned API (`/api/v1/*`), and `@shadestack/client` depends on `@shadestack/core` within one range.

## Developing

The kit is on npm as a pre-release under the `next` tag (`npm install @shadestack/client@next`), and so are the
framework adapters, each at its own version (`@shadestack/next@next`, `nuxt`, `sveltekit`); 0.1.0 isn't out. Working on the kit itself happens inside the SHADE workspace,
which holds its lockfile and where it is the `frontend/` folder beside `shade/`: install from the workspace's root
(`pnpm install` here is refused, `scripts/install-guard.mjs`). Node 26 or later and pnpm (the version in
`package.json`'s `packageManager`).

```sh
pnpm typecheck
pnpm lint
pnpm test                 # every package's unit tests; no database, Redis or Docker
pnpm test:affected        # only the packages a branch changed and those that depend on them
pnpm --filter @shadestack/render test   # one package's own tests
pnpm test:e2e             # the renderer's browser tests (Playwright, Chromium)
pnpm test:frameworks      # the framework matrix (scripts/framework-matrix.mjs)
pnpm test:starters        # builds each starter
pnpm test:e2e:starters    # the use-case starters' browser tests, against SHADE's test instance (in the workspace)
pnpm release:packages --dry-run   # stages, builds, packs and checks every package
```

Browser tests that need a SHADE instance (the site's, the plugins') run from the workspace against SHADE's test
instance. How to contribute is in [CONTRIBUTING.md](CONTRIBUTING.md); the working rules are in [AGENTS.md](AGENTS.md).
