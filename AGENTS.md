# shade-frontend

SHADE's frontend kit: the packages a frontend uses to read and show what a SHADE instance holds, in any framework, and
the starters (decision 0016 point 12). SHADE itself is `shadehq-dev/shade`; the decisions named here (`0016`, `0005`…)
are its records, in that repository's `docs/decisions/`. Read them before proposing a change of direction. The wording
rule of SHADE's AGENTS.md holds here too: SHADE gets no category word, and the words stay plain.

## Working mode
- Every change follows the engineering principles in `engineering-principles.md` (a copy of SHADE's, kept equal by the
  workspace's `pnpm copies`; where they and this file disagree, this file wins): @engineering-principles.md
- Until `@shadestack/core` is on npm, this repository installs and is checked only inside the SHADE workspace, as its
  `frontend/` folder: `pnpm install` from the workspace's root, never here (`scripts/install-guard.mjs`). It has no
  lockfile of its own yet. Its workflows (`.github/workflows`: `ci.yml`, `full.yml`, `release.yml`) follow SHADE's CI
  rules, which the workspace's `pnpm ci:check` holds them to; they are off while the repository is private and can
  run once core is on npm.
- Checks per change: `pnpm typecheck`, `pnpm lint`, `pnpm test:affected`; `pnpm test:e2e` when the renderer, the
  adapters or `e2e/` changed; `pnpm test:starters` when a starter changed, and `pnpm test:e2e:starters` when one with
  browser tests in `e2e/starters/` did (it needs SHADE's test instance, so it runs in the workspace). A change to what the site or the plugins use
  is also checked from the workspace: its `pnpm typecheck` and the site's `pnpm test:e2e` in `site/`.
- Sites read content through the read client over HTTP: of core, the kit uses only `@shadestack/core/sdk` and
  `/schema`, never the database, the plugin SDK or SHADE's test instance (`pnpm lint` refuses them). SHADE's image never
  installs a package of the kit; SHADE's `test/checks/image-packages.test.ts` holds that side.
- Versions: one version line for the kit (the root `package.json`), the adapters' own inside it (`versioning: 'own'`,
  their peer range on `client`, `render` and `interactions` holding the kit's version, a `CHANGELOG.md` section per
  release). The kit's `CHANGELOG.md` names the SHADE range of every release. `pnpm release:packages --dry-run` checks
  them; publishing is from GitHub Actions with provenance only, never by hand (decision 0005 point 1).
- A change that touches SHADE too lands as a pull request in each repository, linking each other and merged together.
  A change to what users can do comes with a pull request in `shade-docs`.
- Tests are in a `test/` folder per package root, mirroring the source path: `packages/<name>/test/`, and
  `test/scripts/` for this repository's scripts. Browser tests stay in `e2e/`.
- Ask before adding a dependency. Commit, push and merge only when asked.

## Packages
- `packages/`: sites in other frameworks (decision 0016): `@shadestack/client` (framework-free: core's read client at its root, which needs no editor package; with the engine packages as optional peers, a site's pages, rendering and the theme as CSS, `@shadestack/client/render`, and the website editor's canvas, `@shadestack/client/canvas`, decision website:0002), `@shadestack/astro` (the `shade()` integration SHADE's own site uses), `@shadestack/next`, `@shadestack/sveltekit`, `@shadestack/nuxt`. See shade-docs: content/4.developers/7.frameworks/.
  - `@shadestack/tree` (`packages/tree`): the new website editor's typed node tree (decision 0015): node types, validation, schema versions, tree operations, comparison per node; framework-free; with the canvas protocol between the editor and a frontend (`@shadestack/tree/canvas`, decision website:0002). The website plugin keeps its pages' trees in json fields and checks them itself (`website:tree`, with `readTree`; decision 0015).
  - `@shadestack/expressions` (`packages/expressions`): the website editor's expressions (decision 0015): the AST, type checker, interpreter and runtime, compilers to template code, formula grammar and URL allow-lists; framework-free, no dependencies, stored by `@shadestack/tree` in its bindings.
  - `@shadestack/styles` (`packages/styles`): the new website editor's styles (decision 0015): classes and local styles (by tree id and node id), variables with light and dark modes, breakpoints, container queries, visitors' settings and feature tests, typed values from a property allow-list, the CSS compiler with its output check, origin rules, the theme as default variables and as CSS (`themeToCss`, `fontFacesCss`; the theme itself is the website plugin's), WCAG contrast; no dependencies; the website plugin stores and compiles a site's styles with it (0012). Class ids and variable names under `shade-` (and classes under `site-`) are SHADE's own.
  - `@shadestack/render` (`packages/render`): the website editor's rendering core (decision 0016): resolves a stored tree with its components, data, visitor (server islands only) and language into plain elements, client island templates and head data; the embed sanitiser, edit-mode markers, render limits, the islands' runtime (alone for the browser: `@shadestack/render/island`), SHADE's accessible widgets (`shade:dialog`…), code components (a frontend's own components by name, rendered on the server, decision website:0002), the page shapes the website plugin's read models give (`PublishedPage`, `PublishedLayout`, `PublishedPart`, `PublishedTheme`; core types none of them) and the conformance suite the Astro, Next, Nuxt and SvelteKit renderers are held to; no dependencies beyond the tree, expressions and styles.
  - `@shadestack/interactions` (`packages/interactions`): the new website editor's interactions (decision 0015): triggers, target nodes, keyframes or timelines and breakpoint scopes as data beside the trees (by tree id), their validation against the trees and styles, the page's JSON, and one small runtime on the Web Animations API (`@shadestack/interactions/runtime`, no imports) that honours reduced motion and binds clicks only to elements that are already interactive; the website plugin uses it for animations and its MCP tools.
  - `@shadestack/a11y` (`packages/a11y`): the website editor's accessibility checker (decision 0015): checks a tree with its layout, component library, styles and languages, inside components and through every branch, and returns `{ errors, warnings }`; errors block publishing; framework-free, on `@shadestack/tree` and `@shadestack/styles` only; the website plugin runs it on the server as its thread task `accessibility`, in a worker thread with a budget (0013 point 21), for its publish check (0012); core doesn't depend on it.
  - `@shadestack/cloudflare` (`packages/cloudflare`): a site on Cloudflare's runtime, with its template.
- `starters/`: starting sites, one per framework (`astro`, `next`, `nuxt`, `sveltekit`) and by use (`content-site`,
  `lead-site`, `internal-tool`, `shop`, `bookings`, `shop-and-booking`); each starter's README says which files only pages made in SHADE
  need. Shade Desk copies them into a new site (`shadehq-dev/shade-desk`).
- `e2e/`: the renderer's browser tests that need no instance (`@shadestack/frontend-e2e`): the render bundles built with
  esbuild for each framework. `e2e/starters/` (`starters.config.ts`) holds the use-case starters' tests that need
  SHADE's test instance, on `@shadestack/e2e` from the SHADE workspace.
