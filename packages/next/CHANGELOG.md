# @shadestack/next

The Next.js adapter has a version line of its own (decision 0012 point 7): a release says which versions of the frontend kit it supports
(its peer range on `@shadestack/client`, `@shadestack/render` and `@shadestack/interactions`) and which Next.js
versions. `pnpm release:packages` refuses to publish a version without a section here.

## 0.1.0-next.0 (5 December 2026)

The first pre-release, on the kit's `next` line. It has everything listed under 0.1.0 below.

## 0.1.0

Not released yet.

- `@shadestack/next` gives its own API and the read client's (`createShadeClient`, `ShadeApiError` and the types of its answers), not everything of `@shadestack/client`: `createSiteClient`, `slugOfSegments`, `hasMainHeading`, `themeToCss` and `fontFacesCss` come from `@shadestack/client/render` (26 November 2026).
- The first release: SHADE's tree renderer and read client for Next.js (decision 0016), for SHADE `^0.1.0`.
- The preview route (`shadePreviewProxy`, `shadePreviewNonce`, `readPreview`) and the revalidate route for SHADE's
  build hook (`revalidateRoute`, `SHADE_REBUILD_TOKEN`).
- The consent banner (decision 0017 point 6): `ConsentBanner` and `ConsentSettingsLink`, thin wrappers of
  `@shadestack/client/consent` held to its conformance fixture; import `@shadestack/client/consent.css` once.
