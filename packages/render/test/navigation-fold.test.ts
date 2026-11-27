import { describe, expect, it } from 'vitest'
import { navigationFoldCss } from '../src/navigation-fold.ts'

describe('navigationFoldCss', () => {
  it('folds a navigation below a mobile-first breakpoint and stands it in a row from it', () => {
    const css = navigationFoldCss([{ id: 'wide', width: 1100 }], 'mobile-first')
    expect(css).toBe(
      '@media (max-width:1099.98px){'
      + '.shade-navigation[data-shade-fold="wide"]>.shade-navigation__toggle:not([hidden]){display:inline-block}'
      + '.shade-navigation--scripted[data-shade-fold="wide"]:not(.shade-navigation--open)>.shade-navigation__nav{display:none}}'
      + '@media (min-width:1100px){'
      + '.shade-navigation[data-shade-fold="wide"]>.shade-navigation__nav>.shade-navigation__content{display:flex;flex-wrap:wrap;align-items:center;gap:1rem}}'
    )
  })

  it('folds at and below a desktop-first breakpoint', () => {
    const css = navigationFoldCss([{ id: 'tablet', width: 991 }], 'desktop-first')
    expect(css).toContain('@media (max-width:991px){')
    expect(css).toContain('@media (min-width:991.02px){')
  })

  it('writes every breakpoint, and nothing for none', () => {
    const css = navigationFoldCss([{ id: 'tablet', width: 768 }, { id: 'desktop', width: 992 }], 'mobile-first')
    expect(css).toContain('[data-shade-fold="tablet"]')
    expect(css).toContain('[data-shade-fold="desktop"]')
    expect(navigationFoldCss([], 'mobile-first')).toBe('')
  })

  it('leaves out a breakpoint whose id or width could break out of the rule', () => {
    expect(navigationFoldCss([{ id: 'a"]{}', width: 900 }, { id: 'ok', width: Number.NaN }], 'mobile-first')).toBe('')
  })
})
