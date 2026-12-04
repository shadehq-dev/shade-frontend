# SHADE's frontend kit

The kit's packages share one version line (decision 0016 point 12 in `shadehq-dev/shade`); each release here says which
SHADE versions it works with. The adapters (`next`, `nuxt`, `sveltekit`) keep changelogs of their own in their folders.

## 0.1.0-next.2

5 December 2026. The pre-release that publishes what 0.1.0-next.1 was to: that tag's release stopped before npm, at
the framework lines, which installed inside frontend/ where the workspace refuses an install. They now run from the
workspace's root. It holds what the 0.1.0 section below lists, and anything in it may still change before 0.1.0.

- Works with SHADE `^0.1.0-next.0`, as before.

## 0.1.0-next.1

4 December 2026. The second pre-release, published to npm under the `next` tag. It holds what the 0.1.0 section below
lists, and anything in it may still change before 0.1.0.

- Works with SHADE `^0.1.0-next.0`, as before. The release workflows now run inside the workspace.

## 0.1.0-next.0

4 December 2026. The first pre-release, published to npm under the `next` tag. It holds what the 0.1.0 section below
lists, and anything in it may still change before 0.1.0.

- Works with SHADE `^0.1.0-next.0`: the kit's packages depend on `@shadestack/core` in that range, and the adapters
  take the kit's packages in that range as peers.

## 0.1.0

Not released yet.

- Works with SHADE `^0.1.0`.
- Module names, directly (4 December 2026): `shade({ plugins })` is `shade({ modules })`, `devPlugins` is `devModules`,
  `pluginSites` is `moduleSites`, the virtual module `virtual:shade/plugin-sites` is `virtual:shade/module-sites`, and
  the site parts are read from the workspace's `modules/` folder.
- Widgets' parts take classes, and styles read a widget's ARIA (27 November 2026): `ComponentInterface.parts` names the
  inner elements of a widget a site may style (`shade:tabs` `list`, `tab`, `panel`, and so on), an instance's `parts`
  gives them classes (checked by `validateTree`, a designer's change), and `@shadestack/render` writes them after the
  widget's own class. `@shadestack/styles` gains the experimental states `selected`, `expanded` and `current`
  (`[aria-selected="true"]`, `[aria-expanded="true"]`, `[aria-current]:not([aria-current="false"])`), after `checked` in the cascade, and
  `@shadestack/a11y` checks contrast in each, seeing a widget's own classes, its parts' classes and the labels an
  instance gives it. `shade:menu` takes an `icon`; its items may come from an Each; `shade:menu-item` takes `language`
  (its link's `hreflang` and `lang`) and `current` (`aria-current="page"`). The widgets' buttons are 24px high at least
  in `render.css`.
- Widgets take classes, and the navigation folds where the site says (27 November 2026): a widget instance's classes
  go on its outermost element in `@shadestack/render` (a tab's on its tab, a menu item's on its list item), and
  `shade:navigation` takes `foldAt`, a breakpoint id of the site's styles or `none` for never (`NO_FOLD` in
  `@shadestack/styles`, whose validation now refuses a breakpoint called `none`), written as `data-shade-fold`. Its
  rules come from `navigationFoldCss(breakpoints, base)` (`@shadestack/render/navigation-fold`), which a site appends
  to its compiled styles; `render.css` keeps the 48rem fold for a navigation without one. `@shadestack/a11y` warns of a
  navigation whose breakpoint the styles don't have (`navigation-fold`), which would never fold.
- Live updates, stores and kept state for any frontend (26 November 2026): `@shadestack/client/live` (`listenForChanges`,
  `openSocket`, `socketAddress`, moved from `@shadestack/render`, which imports them from there), `@shadestack/client/store`
  (`createStore`: the `subscribe` and `getSnapshot` contract) and `@shadestack/client/kept` (the `shade.kept.<name>` keys and
  the `shade:kept` event the islands use). `@shadestack/render` now depends on `@shadestack/client`.
- A value can set a style (26 November 2026): in `@shadestack/tree` a client island's text state may have fixed
  `options` (`StateOption`, 2 to `MAX_STATE_OPTIONS`) and a number a `range` (`StateRange`), never `kept`, its first
  value and a literal `setState` inside them. `@shadestack/styles` takes a rule for such a state, `island: { state,
  is }` (`IslandCondition`, `islandKey`, `StyleContext.islands`, `Editing.island`), written
  `:where([data-shade-state~="<state>:<is>"]) <selector>` after the feature tests in the cascade, and a value
  `{ kind: 'state-number', state, min, max, rest, unit? }` (`StateNumberValue`, `STATE_NUMBER_UNITS`), written
  `clamp(<min>,var(--shade-value-<state>,<rest>),<max>)`, times one unit when it has one; the output check takes both.
  `@shadestack/render`'s `connectIsland` writes the options' values on the island's wrapper as `data-shade-state` (in
  the first view too) and each ranged number, kept to its range, as `--shade-value-<name>` once a frame
  (`styleIslandWrapper`; `Island.types`; `ISLAND_STATE_ATTRIBUTE` and `ISLAND_VALUE_PREFIX` in
  `@shadestack/styles/write`). `@shadestack/a11y` checks contrast under each island state a rule is for and reads an
  island's number at its lowest end.
- Following the pointer (26 November 2026, experimental until a second use adopts it): `@shadestack/interactions`
  takes a `{ on: 'pointer', node, leave? }` trigger with no targets or animation (`PointerInteraction`, one per tree,
  never inside an Each; `Interaction` is now `AnimatedInteraction | PointerInteraction`, `followsPointer` tells them
  apart, and a page's `interactions` may hold a `PagePointer`, `isPagePointer`). Its runtime writes `--shade-pointer-x`
  and `--shade-pointer-y` on the node for a mouse or a pen, once per frame, nothing on touch or under reduced motion.
  `@shadestack/styles` lets a radial gradient's `position` be `'pointer'` with a `rest`, written
  `at var(--shade-pointer-x,<x>%) var(--shade-pointer-y,<y>%)`, and its output check takes exactly those two reads. The
  new entry `@shadestack/styles/write` (`createPropertyWriter`, no imports) is the writer the runtime uses;
  `untrackedPointers` lists the gradients that follow the pointer where no interaction does.
- Typed colour variables (26 November 2026): `compileStyles` registers every colour variable of the collections it
  writes as `@property --<name>{syntax:"\3c color\3e ";inherits:true;initial-value:<hex>}` (its default mode's colour,
  an alias followed), and `themeToCss` the theme's colours the same way, so
  a transition on a variable fades it. `transition-property` takes colour variables, written by name
  (`transition-property:--color-background`; `ValueSpec.names`), and up to 16 items instead of 6. The output check
  takes the registrations in exactly that form.
- Visitors' settings and feature tests as style conditions (26 November 2026): a `StyleRule` may be for `media`
  (`forced-colors`, written `@media (forced-colors:active)`, or `reduced-motion`, `@media
  (prefers-reduced-motion:reduce)`) or for `supports` (`{ property, value, not? }`: an allow-listed property with a
  typed value it takes, no variable or image, written `@supports (property:value)` or `@supports not (…)`), one
  condition per rule. They come after the container queries in the cascade, forced colours before reduced motion
  before feature tests. `CompileOptions.holding` writes the named settings' rules without their query (for a canvas).
  `@shadestack/a11y` checks contrast under reduced motion and each feature test, not under forced colours, and the
  focus checks count all of them.
- A mask (26 November 2026, experimental until a second use adopts it): `@shadestack/styles` allows `mask-image`
  (`none`, or a linear or radial gradient, as `background-image` takes them, with no image), and `mask-size`,
  `mask-position` and `mask-repeat` (the values of their `background-*` twins), in a group of their own, `mask`. They
  are written as the standard properties, without a prefix. `@shadestack/a11y` warns on visible text under a mask whose
  gradient turns fully transparent in some mode (`text-masked`), and says nothing on text hidden from screen readers.
- 3D transforms (25 November 2026, experimental until a second use adopts them): `@shadestack/styles` allows
  `perspective` (none, or a length from 0 to 10000, or a size variable) and `perspective-origin` (a position) for a
  parent, `transform-style` (`flat`, `preserve-3d`) and `backface-visibility` (`visible`, `hidden`); `rotate` also takes
  an axis and an angle (`x 55deg`; x, y or z) and `translate` a third length, a depth (no percentage, -10000 to 10000).
  `ValueSpec` gains `axis` and `depth`. `@shadestack/interactions` keyframes gain `rotateX` and `rotateY` (the angles
  `rotate` takes) and `translateZ` (px, rem, em, vw or vh, within 10000 either way); a keyframe turns about one axis.
  The page format writes the axis as a third item of `rotate` and the depth as a fifth and sixth of `translate`.
  Reduced motion drops them with the rest of the movement, unless the interaction shows the whole end state.
- A text outline (25 November 2026, experimental until a second use adopts it): `@shadestack/styles` allows
  `text-stroke-width` (0 to 8 px, or a size variable) and `text-stroke-color` (a colour or colour variable), written as
  `-webkit-text-stroke-width` and `-webkit-text-stroke-color` (a property's `css` name, `cssName`); `PropertySpec` gains
  `css` and `experimental`. `@shadestack/a11y` reads text with a transparent fill by its outline's colour, and refuses
  such text with an outline under 2px (`text-outline-thin`, an error) unless it is hidden from screen readers and its
  words show elsewhere on the page.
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
- The entries of `@shadestack/render` are named lists, not `export *` (26 November 2026): `@shadestack/render` goes from 175
  names to 115, `@shadestack/render/island` from 40 to 34 and `@shadestack/render/dom` from 5 to 3. What left only
  the package's own files used, or was a re-export of `@shadestack/tree` (`WIDGETS`, `isWidgetName`, `WidgetName`,
  `DIALOG_LEVELS`, `EMBED_RATIOS`: take them from `@shadestack/tree`). `@shadestack/render/testing` is new
  (`pageHtml`, `deferredIslands`, `INTERACTION_ATTRIBUTE`): it holds what only tests use, and leaves the main entry.
  `deferredIslands` stays in `@shadestack/render/island`.
- The entries of `@shadestack/interactions` and `@shadestack/a11y` are named lists, not `export *` (26 November 2026):
  `@shadestack/interactions` goes from 86 names to 65, `@shadestack/interactions/runtime` from 54 to 44 and
  `@shadestack/a11y` from 21 to 15. What left only the packages' own files used (the flash counting, the validation and
  page limits, `milliseconds`, `computedOffsets`, `quote` and `RULE_IDS`, among others). The runtime entry no longer
  re-exports the page format's other names; they stay in `@shadestack/interactions`.
- `@shadestack/styles` exports `IssueCollector` and the small helpers that go with it (`shownKey`, `hasControl`, `isRecord`,
  `join`) (25 November 2026): the one collector of issues that `validateStyles` and `validateInteractions` both
  extend, instead of a copy in each. The issues they list are unchanged.
- `@shadestack/tree` exports `decodeCharacterReference(digits, radix)`, the one decoder of HTML numeric character
  references (25 November 2026); `@shadestack/render`'s tokenizer uses it instead of a copy of its own.
- The adapters give their own API, and `@shadestack/client`'s entries are trimmed (26 November 2026): `@shadestack/next`,
  `nuxt` and `sveltekit` no longer have `export * from '@shadestack/client'`; each has a named list, which goes from 68,
  63 and 61 names to 52, 47 and 45. What left comes from `@shadestack/client` and `@shadestack/client/render`:
  `createSiteClient`, `slugOfSegments`, `hasMainHeading`, `themeToCss`, `fontFacesCss`, `SiteData`, `PublishedLayout`,
  `callAccountRoute`, `reportErrors`, `ImageValue` and the other names nobody imported through an adapter.
  `@shadestack/astro/tree` goes from 17 names to 10 (`cacheHeaders`, `pageSources`, `renderServerIsland`, `sourceKey`,
  `visitorProjection`, `VISITOR_FIELDS` and `CodeComponentProps` left). `@shadestack/client/consent` goes from 25 names
  to 10 (the store and the cookie helpers left) and `@shadestack/client/render` from 46 to 42 (`accountSessionUrl`,
  `VISITOR_FIELDS`, `islandSecret` and `ISLAND_SECRET_ENV`; `islandSecret` and `ISLAND_SECRET_ENV` stay in
  `@shadestack/client/islands`).
- `PublishedSeo.structuredData` (`@shadestack/render`): a page's own structured data (JSON-LD objects) for `headData`; the Astro,
  Next, Nuxt and SvelteKit starters write it in the page's head (25 November 2026).
- The kit's first version line: `@shadestack/client`, `astro`, `cloudflare`, `tree`, `expressions`, `styles`, `render`,
  `interactions` and `a11y` at 0.1.0, moved from `shadehq-dev/shade` with the starters (24 November 2026).
