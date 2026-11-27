import { KEY, type Breakpoint, type BreakpointBase } from '@shadestack/styles'

/*
 * Where a navigation (`shade:navigation`) folds when its `foldAt` names a breakpoint of the site's styles. A media
 * query can't read a custom property, so `render.css` can't hold it: the site's compiled styles carry these rules, one
 * block per breakpoint, written after the compiler's own (the website plugin's `styles.css` and its canvas). Wider, a
 * navigation with `data-shade-fold` stands in a row by `render.css` alone, as one set never to fold does.
 */

/** The media query below which (mobile-first) or at and below which (desktop-first) a breakpoint's navigation folds. */
function narrowQuery({ width }: Breakpoint, base: BreakpointBase): string {
  // Mobile-first, a breakpoint's styles start at its width: below it is narrow. Desktop-first they end at it.
  return `@media (max-width:${base === 'mobile-first' ? width - 0.02 : width}px)`
}

/**
 * The fold rules of every breakpoint: narrower, the navigation's button shows, its menu is hidden once scripted and
 * closed, and opened it stacks. These outrank `render.css`'s row (an attribute value and a pseudo-class more). A
 * breakpoint that isn't an id or a width (a sheet validated by `@shadestack/styles` never has one) is left out, so
 * nothing can break out of a selector.
 */
export function navigationFoldCss(breakpoints: readonly Breakpoint[], base: BreakpointBase): string {
  let css = ''
  for (const breakpoint of breakpoints) {
    if (!KEY.test(breakpoint.id) || !Number.isFinite(breakpoint.width)) continue
    const at = `[data-shade-fold="${breakpoint.id}"]`
    css += `${narrowQuery(breakpoint, base)}{.shade-navigation${at}>.shade-navigation__toggle:not([hidden]){display:inline-block}`
      + `.shade-navigation--scripted${at}:not(.shade-navigation--open)>.shade-navigation__nav{display:none}`
      + `.shade-navigation${at}>.shade-navigation__nav>.shade-navigation__content{display:block}}`
  }
  return css
}
