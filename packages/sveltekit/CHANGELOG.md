# @shadestack/sveltekit

The SvelteKit adapter has a version line of its own (decision 0012 point 7): a release says which versions of the frontend kit it supports
(its peer range on `@shadestack/client`, `@shadestack/render` and `@shadestack/interactions`) and which SvelteKit
versions. `pnpm release:packages` refuses to publish a version without a section here.

## 0.1.0-next.0 (5 December 2026)

The first pre-release, on the kit's `next` line. It has everything listed under 0.1.0 below.

## 0.1.0

Not released yet.

- `@shadestack/sveltekit` gives its own API and the read client's (`createShadeClient`, `ShadeApiError` and the types of its answers), not everything of `@shadestack/client`: `createSiteClient`, `slugOfSegments`, `hasMainHeading`, `themeToCss` and `fontFacesCss` come from `@shadestack/client/render` (26 November 2026).
- The first release: SHADE's tree renderer and read client for SvelteKit (decision 0016), for SHADE `^0.1.0`.
- SvelteKit `^2.26.0 || ^3.0.0`: the base path comes from `resolve` in `$app/paths` (SvelteKit 3 has no `base`).
- The preview route: `readPreview` in its `load`, `shadePreviewHandle` (`@shadestack/sveltekit/preview`, with
  `kit.csp`) for its headers and policy.
- The consent banner (decision 0017 point 6): `ConsentBanner` and `ConsentSettingsLink`, thin wrappers of
  `@shadestack/client/consent` held to its conformance fixture; import `@shadestack/client/consent.css` once.
