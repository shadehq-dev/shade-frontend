# @shadestack/nuxt

The Nuxt adapter has a version line of its own (decision 0012 point 7): a release says which versions of the frontend kit it supports
(its peer range on `@shadestack/client`, `@shadestack/render` and `@shadestack/interactions`) and which Nuxt
versions. `pnpm release:packages` refuses to publish a version without a section here.

## 0.1.0-next.0 (5 December 2026)

The first pre-release, on the kit's `next` line. It has everything listed under 0.1.0 below.

## 0.1.0

Not released yet.

- `@shadestack/nuxt` gives its own API and the read client's (`createShadeClient`, `ShadeApiError` and the types of its answers), not everything of `@shadestack/client`: `createSiteClient`, `slugOfSegments`, `hasMainHeading`, `themeToCss` and `fontFacesCss` come from `@shadestack/client/render` (26 November 2026).
- The first release: SHADE's tree renderer and read client for Nuxt (decision 0016), for SHADE `^0.1.0`.
- The preview route: the module gives `/preview` its headers and policy; `readPreview` and `shadePreviewHeaders` for
  its server route. The rebuild route for SHADE's build hook (`POST /shade-rebuild`, `SHADE_REBUILD_TOKEN`) clears
  Nitro's cached pages.
- The consent banner (decision 0017 point 6): the module registers `<ShadeConsentBanner>` and
  `<ShadeConsentSettingsLink>`, thin wrappers of `@shadestack/client/consent` held to its conformance fixture, and adds
  its stylesheet.
