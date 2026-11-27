import { KEY, type Breakpoint, type BreakpointBase } from '@shadestack/styles'

/*
 * Where a navigation (`shade:navigation`) folds when its `foldAt` names a breakpoint of the site's styles. A media
 * query can't read a custom property, so `render.css` can't hold it: the site's compiled styles carry these rules,
 * one pair per breakpoint, written after the compiler's own (the website plugin's `styles.css` and its canvas).
 */

const ROW = 'display:flex;flex-wrap:wrap;align-items:center;gap:1rem'

/** The narrow and wide media queries of a breakpoint: the navigation folds in the first and stands in a row in the second. */
function foldQueries(breakpoint: Breakpoint, base: BreakpointBase): [narrow: string, wide: string] {
  // Mobile-first, a breakpoint's styles start at its width: below it is narrow. Desktop-first they end at it.
  const { width } = breakpoint
  return base === 'mobile-first'
    ? [`@media (max-width:${width - 0.02}px)`, `@media (min-width:${width}px)`]
    : [`@media (max-width:${width}px)`, `@media (min-width:${width + 0.02}px)`]
}

/**
 * The fold rules of every breakpoint: below it the navigation's button shows and, once scripted and closed, the menu
 * is hidden; from it what the menu holds stands in a row. A breakpoint that isn't an id or a width (a sheet validated
 * by `@shadestack/styles` never has one) is left out, so nothing can break out of a selector.
 */
export function navigationFoldCss(breakpoints: readonly Breakpoint[], base: BreakpointBase): string {
  let css = ''
  for (const breakpoint of breakpoints) {
    if (!KEY.test(breakpoint.id) || !Number.isFinite(breakpoint.width)) continue
    const at = `[data-shade-fold="${breakpoint.id}"]`
    const [narrow, wide] = foldQueries(breakpoint, base)
    css += `${narrow}{.shade-navigation${at}>.shade-navigation__toggle:not([hidden]){display:inline-block}`
      + `.shade-navigation--scripted${at}:not(.shade-navigation--open)>.shade-navigation__nav{display:none}}`
      + `${wide}{.shade-navigation${at}>.shade-navigation__nav>.shade-navigation__content{${ROW}}}`
  }
  return css
}
