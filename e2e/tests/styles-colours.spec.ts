import { expect, test, type Page } from '../test.ts'
import { compileStyles, type StyleSheet } from '../../packages/styles/src/index.ts'
import { hex, keyword, ref } from '../../packages/styles/src/testing.ts'

/*
 * Colour variables as typed properties (decision 0015 point 20) in a real browser: the compiled styles register each
 * colour variable as a `<color>` (its syntax written with hex escapes), so a transition on the variables themselves
 * fades them when the mode switches, and with them what is drawn from them inside a gradient. Checked by pausing the
 * transition halfway and reading the variables and the gradient; without the registrations nothing animates.
 */

const ORIGIN = 'https://colours.test'

const styles: StyleSheet = {
  version: 1,
  base: 'mobile-first',
  breakpoints: [],
  variables: [{
    id: 'lights',
    modes: ['light', 'dark'],
    variables: [
      { name: 'bg', type: 'color', values: { light: hex('#ffffff'), dark: hex('#000000') } },
      { name: 'glow', type: 'color', values: { light: hex('#ff0000'), dark: hex('#0000ff') } }
    ]
  }],
  classes: [{
    id: 'page',
    name: 'Page',
    rules: [{
      declarations: {
        'background-color': ref('bg'),
        'background-image': { kind: 'gradient', angle: 90, stops: [{ color: ref('glow') }, { color: hex('#00ff00') }] },
        'transition-property': { kind: 'list', items: [ref('bg'), ref('glow')] },
        'transition-duration': { kind: 'time', value: 1000, unit: 'ms' },
        'transition-timing-function': keyword('linear')
      }
    }]
  }]
}

async function open(page: Page, css: string) {
  const html = `<!doctype html><html lang="en" data-shade-mode="light"><head><meta charset="utf-8"><title>Colours</title><style>${css}</style></head>
<body><main class="page" id="page"><h1>Lights</h1></main></body></html>`
  await page.route(`${ORIGIN}/**`, route => route.fulfill({ contentType: 'text/html', body: html }))
  await page.goto(`${ORIGIN}/`)
}

/** Switches to dark, pauses every animation at 500 ms of 1000, and reads the variables and the gradient there. */
async function halfway(page: Page) {
  return page.evaluate(async () => {
    const element = document.getElementById('page')!
    getComputedStyle(element).getPropertyValue('--bg')
    document.documentElement.setAttribute('data-shade-mode', 'dark')
    const animations = document.getAnimations()
    for (const animation of animations) {
      animation.pause()
      animation.currentTime = 500
    }
    const style = getComputedStyle(element)
    return {
      animations: animations.length,
      bg: style.getPropertyValue('--bg').trim(),
      glow: style.getPropertyValue('--glow').trim(),
      background: style.backgroundColor,
      image: style.backgroundImage
    }
  })
}

test('fades the colour variables themselves when the mode switches: halfway, the variables and the gradient are between', async ({ page }) => {
  const compiled = compileStyles(styles)
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.issues))
  expect(compiled.css).toContain('@property --bg{syntax:"\\3c color\\3e ";inherits:true;initial-value:#ffffff}')
  expect(compiled.css).not.toContain('<')
  await open(page, compiled.css)
  const half = await halfway(page)
  expect(half.animations).toBe(2)
  // Halfway from white to black, and from red to blue (sRGB, as transitions on <color> interpolate by default).
  expect(half.bg).toMatch(/^rgb\((12[78]), \1, \1\)$/)
  expect(half.background).toBe(half.bg)
  expect(half.glow).toMatch(/^rgb\(12[78], 0, 12[78]\)$/)
  expect(half.image).toContain(half.glow)
})

test('without the registrations, the variables jump: nothing animates', async ({ page }) => {
  const compiled = compileStyles(styles)
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.issues))
  await open(page, compiled.css.replace(/@property [^}]*\}/g, ''))
  const half = await halfway(page)
  expect(half.animations).toBe(0)
  expect(half.bg).toBe('#000000')
})
