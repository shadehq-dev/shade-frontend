import { describe, expect, it } from 'vitest'
import { compileStyles, cssProblem } from '../src/compile.ts'
import type { StyleSheet } from '../src/model.ts'
import { classSelector, cssIdentifier } from '../src/serialize.ts'
import { siteStyles, withDeclarations } from './testing/helpers.ts'
import { validateStyles } from '../src/validate.ts'
import { hex, keyword, px, ref, rem } from '../src/values.ts'

function css(styles: unknown, options = {}): string {
  const result = compileStyles(styles, options)
  if (!result.ok) throw new Error(JSON.stringify(result.issues))
  return result.css
}

/** A deep copy with every object's keys in reverse order, as another client might send them. */
function reversed<T>(value: T): T {
  if (Array.isArray(value)) return value.map(reversed) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reversed(item)])) as T
  return value
}

describe('compileStyles', () => {
  it('writes the sample site as one ordered, minified file (snapshot)', async () => {
    const output = css(siteStyles())
    expect(output).not.toMatch(/\n|\s{2}|;}/)
    // One rule per line in the snapshot, so a change reads as a diff.
    await expect(output.replaceAll('}', '}\n')).toMatchFileSnapshot('./__snapshots__/site.css')
  })

  it('gives the same bytes for the same styles, whatever order their keys come in', () => {
    const output = css(siteStyles())
    expect(css(siteStyles())).toBe(output)
    expect(css(reversed(siteStyles()))).toBe(output)
    const shuffledLocal = siteStyles()
    const zz = { rules: [{ declarations: { color: hex('#000') } }] }
    shuffledLocal.local = { 'page-2': { zz, aa: zz }, ...shuffledLocal.local }
    const sortedLocal = siteStyles()
    sortedLocal.local = { ...sortedLocal.local, 'page-2': { aa: zz, zz } }
    expect(css(shuffledLocal)).toBe(css(sortedLocal))
  })

  it('writes declarations in the allow-list\'s order', () => {
    expect(css(withDeclarations({ 'color': hex('#000'), 'display': keyword('flex'), 'margin-top': px(1) }))).toContain('.probe{display:flex;margin-top:1px;color:#000}')
  })

  it('writes nothing when the styles are refused', () => {
    const result = compileStyles(withDeclarations({ color: keyword('red;}body{') }))
    expect(result.ok).toBe(false)
    expect(result).not.toHaveProperty('css')
  })

  it('writes variables on :root, the other modes under prefers-color-scheme and data-shade-mode', () => {
    const output = css(siteStyles())
    expect(output.slice(output.indexOf(':root{'))).toMatch(/^:root\{--gray-50:#f8fafc;/)
    expect(output).toContain('@media (prefers-color-scheme:dark){:root:not([data-shade-mode]){--brand:#60a5fa;--surface:var(--gray-900);--text:var(--gray-50)}}')
    expect(output).toContain('[data-shade-mode=dark]{--brand:#60a5fa;--surface:var(--gray-900);--text:var(--gray-50)}')
    expect(output).not.toContain('prefers-color-scheme:light')
  })

  it('writes the default mode under data-shade-mode too, so a mode can be picked on any element inside another', () => {
    const output = css(siteStyles())
    // A light section inside a dark page gets the light values back; variables the same in every mode are left out.
    expect(output).toContain('[data-shade-mode=light]{--brand:#2563eb;--surface:var(--gray-50);--text:var(--gray-900)}')
    expect(output).not.toMatch(/\[data-shade-mode=(light|dark)\]\{(?:[^}]*;)?--(gray-50|space-m):/)
    expect(output.indexOf('[data-shade-mode=light]')).toBeLessThan(output.indexOf('[data-shade-mode=dark]'))
  })

  it('writes a dark-first collection\'s light values under prefers-color-scheme: light', () => {
    const styles: StyleSheet = { version: 1, base: 'mobile-first', breakpoints: [], classes: [], variables: [{ id: 'night', modes: ['dark', 'light'], variables: [{ name: 'bg', type: 'color', values: { dark: hex('#000'), light: hex('#fff') } }] }] }
    expect(css(styles)).toBe('@property --bg{syntax:"\\3c color\\3e ";inherits:true;initial-value:#000}:root{--bg:#000}@media (prefers-color-scheme:light){:root:not([data-shade-mode]){--bg:#fff}}[data-shade-mode=light]{--bg:#fff}[data-shade-mode=dark]{--bg:#000}')
  })

  it('orders breakpoints by the base: max-width widest first, or min-width narrowest first', () => {
    const desktop = css(siteStyles())
    expect(desktop.indexOf('@media (max-width:991px)')).toBeLessThan(desktop.indexOf('@media (max-width:767px)'))
    const styles = siteStyles()
    styles.base = 'mobile-first'
    styles.breakpoints = [{ id: 'mobile', width: 992 }, { id: 'tablet', width: 768 }]
    const mobile = css(styles)
    expect(mobile).not.toContain('max-width')
    expect(mobile.indexOf('@media (min-width:768px)')).toBeLessThan(mobile.indexOf('@media (min-width:992px)'))
  })

  it('puts rules under the same query in one block, and leaves out empty rules', () => {
    const output = css(siteStyles())
    expect(output.match(/@media \(max-width:767px\)/g)).toHaveLength(1)
    expect(output).toContain('@media (max-width:767px){.card{padding-top:1rem}[data-s="z48ztc:hero01"]{font-size:1.75rem}}')
    expect(css(withDeclarations({}, { state: 'active' }))).not.toContain('.probe')
  })

  it('leaves out the variables of the collections a frontend writes itself, and keeps referring to them', () => {
    const output = css(siteStyles(), { omitCollections: ['colors'] })
    expect(output).not.toMatch(/--brand:|--gray-50:|prefers-color-scheme|data-shade-mode=/)
    expect(output).toContain('--space-m:1.5rem')
    expect(output).toContain('background-color:var(--brand)')
  })

  it('makes a container class a query container, with or without a base rule of its own', () => {
    expect(css(siteStyles())).toContain('.card-grid{container:c-card-grid/inline-size;display:grid;row-gap:var(--space-m)}')
    const styles = siteStyles()
    styles.classes[0]!.rules = []
    expect(css(styles)).toContain('.card-grid{container:c-card-grid/inline-size}')
    expect(css(siteStyles())).toContain('@container c-card-grid (min-width:480px){.card{padding-top:2rem}}')
  })

  it('writes a container query with both widths', () => {
    const styles = siteStyles()
    styles.containers![0]!.maxWidth = 799
    expect(css(styles)).toContain('@container c-card-grid (min-width:480px) and (max-width:799px){')
  })

  it('gives every selector the same specificity: one class or attribute, a state in :where(), a pseudo-element', () => {
    const output = css(siteStyles()).replace(/@property [^}]*\}/g, '').replace(/@(media|container) [^{]*\{/g, '')
    const selectors = [...output.matchAll(/([^{}]+)\{/g)].map(match => match[1]!).filter(selector => !selector.startsWith(':root') && !selector.startsWith('[data-shade-mode'))
    expect(selectors.length).toBeGreaterThan(8)
    for (const selector of selectors) expect(selector).toMatch(/^(\.[A-Za-z_-][\w-]*|\[data-s="[0-9a-z]+:[\w-]+"\])(:where\(:[a-z-]+\))?(::[a-z]+)?$/)
  })

  it('writes the checked state for a checked input and for what holds one, under breakpoints too', () => {
    const styles = siteStyles()
    styles.classes.push({ id: 'choice', name: 'Choice', rules: [
      { declarations: { 'background-color': hex('#fff') } },
      { state: 'checked', declarations: { 'background-color': hex('#000') } },
      { state: 'checked', breakpoint: 'mobile', declarations: { color: hex('#fff') } }
    ] })
    const output = css(styles)
    expect(output).toContain('.choice:where(:checked,:has(:checked)){background-color:#000}')
    expect(output).toContain('@media (max-width:767px){.choice:where(:checked,:has(:checked)){color:#fff}}')
    // After hover and focus (a checked choice keeps its look under the pointer), before disabled.
    expect(output.indexOf('.choice:where(:checked')).toBeGreaterThan(output.indexOf('.button:where(:focus-visible)'))
    expect(output.indexOf('.choice:where(:checked')).toBeLessThan(output.indexOf('.button:where(:disabled)'))
    expect(cssProblem(output)).toBeNull()
  })

  it('writes the selected, expanded and current states from their ARIA attributes, after checked and before disabled', () => {
    const styles = siteStyles()
    styles.classes.push({ id: 'pill', name: 'Pill', rules: [
      { state: 'selected', declarations: { 'background-color': hex('#000') } },
      { state: 'expanded', declarations: { color: hex('#111') } },
      { state: 'current', declarations: { color: hex('#222') } },
      { state: 'checked', declarations: { color: hex('#333') } }
    ] })
    const output = css(styles)
    expect(output).toContain('.pill:where([aria-selected="true"]){background-color:#000}')
    expect(output).toContain('.pill:where([aria-expanded="true"]){color:#111}')
    expect(output).toContain('.pill:where([aria-current]:not([aria-current="false"])){color:#222}')
    expect(output.indexOf('.pill:where([aria-selected')).toBeGreaterThan(output.indexOf('.pill:where(:checked'))
    expect(output.indexOf('.pill:where([aria-current')).toBeLessThan(output.indexOf('.button:where(:disabled)'))
    expect(cssProblem(output)).toBeNull()
  })

  it('escapes a class id that starts with a digit', () => {
    expect(cssIdentifier('2col')).toBe('\\32 col')
    expect(cssIdentifier('-1x')).toBe('-\\31 x')
    expect(cssIdentifier('-')).toBe('\\2d ')
    expect(cssIdentifier('--wide')).toBe('--wide')
    const styles = siteStyles()
    styles.classes.push({ id: '2col', name: 'Two columns', rules: [{ declarations: { display: keyword('grid') } }] })
    expect(css(styles)).toContain(`${classSelector('2col')}{display:grid}`)
  })

  it('compiles every edge class id the validator takes, each escaped only as cssProblem accepts', () => {
    const selectors = { '-': '.\\2d ', '1a': '.\\31 a', '-1': '.-\\31 ', '--x': '.--x', '_': '._', '-_': '.-_', '9': '.\\39 ' }
    const styles = siteStyles()
    for (const id of Object.keys(selectors)) styles.classes.push({ id, name: id, rules: [{ declarations: { display: keyword('grid') } }, { state: 'hover', pseudo: 'before', declarations: { color: hex('#000') } }] })
    expect(validateStyles(styles).ok).toBe(true)
    const output = css(styles)
    for (const [id, selector] of Object.entries(selectors)) {
      expect(classSelector(id)).toBe(selector)
      expect(output).toContain(`${selector}{display:grid}`)
      expect(output).toContain(`${selector}:where(:hover)::before{color:#000}`)
    }
    expect(cssProblem(output)).toBeNull()
    // A lone dash, or a digit (after a dash or not), unescaped is not an identifier, so the last check refuses it.
    for (const head of ['.-', '.-1', '.1a', '.\\-']) expect(cssProblem(`${head}{display:grid}`), head).not.toBeNull()
  })

  it('writes an alias of a variable that changes with the mode in every data-shade-mode block', () => {
    const styles = siteStyles()
    // `accent` (one mode) refers to `brand` (light and dark), `ring` to `accent`, `glow` (a shadow) to `ring`;
    // declared only on :root they would keep the root's brand inside [data-shade-mode=dark].
    styles.variables[1]!.variables.push(
      { name: 'accent', type: 'color', values: { light: ref('brand') } },
      { name: 'ring', type: 'color', values: { light: ref('accent') } },
      { name: 'glow', type: 'shadow', values: { light: { kind: 'shadow', layers: [{ x: px(0), y: px(0), blur: px(4), color: ref('ring') }] } } },
      { name: 'plain', type: 'color', values: { light: ref('gray-50') } }
    )
    const output = css(styles)
    for (const mode of ['light', 'dark']) {
      const block = new RegExp(String.raw`\[data-shade-mode=${mode}\]\{([^}]*)\}`).exec(output)![1]!
      expect(block, mode).toContain('--accent:var(--brand)')
      expect(block, mode).toContain('--ring:var(--accent)')
      expect(block, mode).toContain('--glow:0px 0px 4px var(--ring)')
      // `gray-50` is the same in every mode, so an alias of it needs no redeclaring.
      expect(block, mode).not.toContain('--plain:')
    }
    expect(output).toContain('[data-shade-mode=dark]{--brand:#60a5fa;--surface:var(--gray-900);--text:var(--gray-50);--accent:var(--brand);--ring:var(--accent);--glow:0px 0px 4px var(--ring)}')
    // prefers-color-scheme changes the values on :root itself, where the aliases are declared, so it needs none.
    expect(output).toContain('@media (prefers-color-scheme:dark){:root:not([data-shade-mode]){--brand:#60a5fa;--surface:var(--gray-900);--text:var(--gray-50)}}')
    expect(cssProblem(output)).toBeNull()
  })

  it('writes no data-shade-mode block for an alias when no variable changes with the mode', () => {
    const styles: StyleSheet = { version: 1, base: 'mobile-first', breakpoints: [], classes: [], variables: [{ id: 'one', modes: ['light'], variables: [{ name: 'a', type: 'color', values: { light: hex('#000') } }, { name: 'b', type: 'color', values: { light: ref('a') } }] }] }
    expect(css(styles)).toBe('@property --a{syntax:"\\3c color\\3e ";inherits:true;initial-value:#000}@property --b{syntax:"\\3c color\\3e ";inherits:true;initial-value:#000}:root{--a:#000;--b:var(--a)}')
  })

  it('resolves media images when compiling, and warns about one that is gone', () => {
    const mediaId = '0b0e4f6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b'
    const styles = withDeclarations({ 'background-image': { kind: 'image', mediaId }, 'color': hex('#000') })
    expect(css(styles, { resolveMedia: (id: string) => id === mediaId ? `/uploads/${id}.webp` : null })).toContain(`.probe{color:#000;background-image:url("/uploads/${mediaId}.webp")}`)
    const result = compileStyles(styles, { resolveMedia: () => null })
    expect(result.ok && result.css).toContain('.probe{color:#000}')
    expect(result.ok && result.warnings).toEqual([{ path: 'class probe background-image', message: expect.stringContaining('media library'), key: 'styles.errors.imageLeftOut' }])
    const unsafe = compileStyles(styles, { resolveMedia: () => 'javascript:alert(1)' })
    expect(unsafe.ok && unsafe.css).not.toContain('javascript')
    // An address may hold characters the last check looks for elsewhere: an @, a colon, a semicolon.
    // The media library's own address on a developer's machine is http.
    for (const url of ['https://cdn.example.com/media/hero@2x.webp', '/uploads/a;b.webp', 'https://cdn.example.com/x.webp?v=1&f=webp#a:b', 'http://localhost:3000/uploads/a.webp']) {
      expect(css(styles, { resolveMedia: () => url })).toContain(`background-image:url("${url}")`)
    }
  })

  it('writes the fluid range of the sheet, or the default one', () => {
    const styles = withDeclarations({ 'font-size': { kind: 'fluid', min: rem(1), max: rem(2) } })
    expect(css(styles)).toContain('font-size:clamp(1rem,.6479rem + 1.5023vw,2rem)')
    styles.fluid = { minViewport: 320, maxViewport: 1280 }
    expect(css(styles)).toContain('font-size:clamp(1rem,.6667rem + 1.6667vw,2rem)')
  })

  it('keeps a pseudo-element\'s content a string that cannot close anything', () => {
    const output = css(withDeclarations({ content: { kind: 'string', value: '"}</style><script>alert(1)</script>' } }, { pseudo: 'before' }))
    expect(output).toContain('.probe::before{content:"\\22 \\7d \\3c \\2f style\\3e \\3c script\\3e alert\\28 1\\29 \\3c \\2f script\\3e "}')
    expect(output).not.toContain('<')
    expect(cssProblem(output)).toBeNull()
  })
})

describe('cssProblem: the last check on the output', () => {
  it('passes what the compiler writes', () => {
    expect(cssProblem(css(siteStyles()))).toBeNull()
    expect(cssProblem('')).toBeNull()
  })

  it('refuses what the compiler never writes', () => {
    const bad = {
      'a <': '.a{color:red}</style><script>',
      '@import': '@import url("/x.css");.a{color:red}',
      '@font-face': '@font-face{font-family:x}',
      'expression': '.a{width:expression(alert(1))}',
      'javascript:': '.a{background-image:url("javascript:alert(1)")}',
      'an unquoted url': '.a{background-image:url(/x.png)}',
      'another host by //': '.a{background-image:url("//evil.example/x.png")}',
      'a raw backslash': '.a{content:"\\"}',
      'an escape without its space': '.a{content:"\\7d"}',
      'a closing brace': '.a{color:red}}body{color:red}',
      'an open block': '.a{color:red',
      'a quote outside a string': '.a{font-family:"x}"}',
      'a single quote': '.a{font-family:\'x\'}',
      'a quote in a grid area': '.a{grid-template-areas:"a" "b}.c{"}',
      'behavior': '.a{behavior:url("/x.htc")}'
    }
    for (const [what, sample] of Object.entries(bad)) expect(cssProblem(sample), what).not.toBeNull()
  })

  it('refuses blocks outside the compiler\'s grammar: injected selectors, queries and properties', () => {
    const bad = {
      'a block injected after a rule': '.g{display:red}*{display:none}',
      'body': '.a{color:red}body{color:red}',
      'the universal selector alone': '*{display:none}',
      'another attribute': '[data-shade-node]{display:none}',
      'a descendant': '.a .b{color:red}',
      'a compound class': '.a.b{color:red}',
      ':has()': '.a:has(.b){color:red}',
      'a state off the list': '.a:where(:visited){color:red}',
      'a :has() off the list': '.a:where(:checked,:has(.b)){color:red}',
      'half the checked state': '.a:where(:has(:checked)){color:red}',
      'a state outside :where()': '.a:hover{color:red}',
      'a pseudo-element off the list': '.a::selection{color:red}',
      'a local style key without its tree': '[data-s="hero01"]{color:red}',
      'a custom property on a rule': '.a{--x:red}',
      'a property on :root that is not custom': ':root{display:none}',
      'a property off the allow-list': '.a{transform:skew(10deg)}',
      'a vendor property off the allow-list': '.a{-webkit-box-reflect:below}',
      'an allow-list name the compiler writes with its prefix': '.a{text-stroke-width:1px}',
      'a declaration without a value': '.a{color:}',
      'a declaration without a property': '.a{:red}',
      'a media query the compiler never writes': '@media screen{.a{color:red}}',
      'a nested at-rule': '@media (max-width:1px){@media (max-width:2px){.a{color:red}}}',
      'a container query on a name it never writes': '@container x (min-width:1px){.a{color:red}}',
      'a block inside a rule': '.a{color:red;.b{color:red}}',
      'text after the last block': '.a{color:red}x',
      'a class under shade-': '.shade-consent{display:none}',
      'a class under shade-, in another case': '.SHADE-consent{display:none}',
      'a class under site-, with a state and a pseudo-element': '.Site-header:where(:hover)::before{display:none}',
      'a custom property under shade-': ':root{--shade-accent:#000}',
      'a custom property under shade- in a mode': '[data-shade-mode=dark]{--brand:#000;--shade-accent:#000}',
      'a rule reading a reserved custom property': '.a{color:var(--shade-accent)}',
      'a variable reading a reserved custom property, in another case': ':root{--a:var(--SHADE-accent)}',
      'the pointer\'s property read without its rest': '.a{background-image:radial-gradient(at var(--shade-pointer-x) 50%,#000,#fff)}',
      'another of the pointer\'s names': '.a{background-image:radial-gradient(at var(--shade-pointer-z,50%) 50%,#000,#fff)}',
      'the pointer\'s property declared': ':root{--shade-pointer-x:50%}',
      'an island\'s number read without its rest': '.a{opacity:var(--shade-value-level)}',
      'an island\'s number read with a length as its rest': '.a{width:var(--shade-value-size,4px)}',
      'an island\'s number declared': ':root{--shade-value-size:4}',
      'an island\'s state on an attribute it never writes': ':where([data-shade-states~="picked:site"]) .a{color:red}',
      'an island\'s state matched other than by its token': ':where([data-shade-state="picked:site"]) .a{color:red}',
      'an island\'s state after the class': '.a :where([data-shade-state~="picked:site"]){color:red}',
      '!important': '.a{color:red!important}',
      '! important with a space': '.a{color:red ! important}',
      '!important on a custom property': ':root{--a:#000 !IMPORTANT}'
    }
    for (const [what, sample] of Object.entries(bad)) expect(cssProblem(sample), what).not.toBeNull()
  })

  it('passes every head and property the compiler writes', () => {
    const styles = siteStyles()
    styles.classes.push({ id: '2col', name: 'Two columns', rules: [{ state: 'focus-visible', pseudo: 'marker', declarations: { color: hex('#000') } }] })
    styles.containers![0]!.maxWidth = 900
    const output = css(styles)
    expect(output).toContain('@container c-card-grid (min-width:480px) and (max-width:900px){')
    expect(cssProblem(output)).toBeNull()
    expect(cssProblem('.a{background-image:url("/a;b.webp")}')).toBeNull()
    // Reserved prefixes count only at the start: a class or variable that holds one further on passes, as does a ! in an address.
    expect(cssProblem('.my-shade-x{color:#000}.x--shade-y{color:#000}.--site-z{color:#000}:root{--my-shade-x:#000;--a:var(--my-shade-x)}')).toBeNull()
    expect(cssProblem('.a{background-image:url("/a!b.webp")}')).toBeNull()
    expect(cssProblem('.a{color:transparent;-webkit-text-stroke-width:2px;-webkit-text-stroke-color:#000}')).toBeNull()
    // A centre that follows the pointer reads the runtime's two properties, each with its rest.
    const pointer = compileStyles(withDeclarations({ 'background-image': { kind: 'radial-gradient', position: 'pointer', rest: { x: 72, y: 34 }, stops: [{ color: hex('#fff') }, { color: hex('#000') }] } }))
    expect(pointer.ok && pointer.css).toContain('radial-gradient(at var(--shade-pointer-x,72%) var(--shade-pointer-y,34%),#fff,#000)')
    // An island's state as an ancestor in :where(), and its numbers with their rest.
    const island = compileStyles(withDeclarations({ opacity: { kind: 'state-number', state: 'level', min: 0.2, max: 1, rest: 0.6 }, width: { kind: 'state-number', state: 'size', min: 0, max: 96, rest: 40, unit: 'px' } }, { island: { state: 'picked', is: 'all-plugins' }, state: 'hover' }))
    expect(island.ok && island.css).toContain(':where([data-shade-state~="picked:all-plugins"]) .probe:where(:hover){width:clamp(0px,var(--shade-value-size,40)*1px,96px);opacity:clamp(.2,var(--shade-value-level,.6),1)}')
  })
})

describe('compileStyles: input that is not plain data', () => {
  /** Styles whose probe rule's `display` keyword reads `block` the first `safe` times, then an injection. */
  function switching(safe: number) {
    const styles = withDeclarations({ display: keyword('block') })
    let reads = 0
    const value = styles.classes.at(-1)!.rules[0]!.declarations.display!
    Object.defineProperty(value, 'value', { enumerable: true, get: () => ++reads <= safe ? 'block' : 'red}*{display:none' })
    return styles
  }

  it('writes from a plain copy: a getter cannot show the checks one value and the writer another', () => {
    for (let safe = 0; safe <= 6; safe++) {
      const result = compileStyles(switching(safe))
      if (result.ok) {
        expect(result.css, `safe ${safe}`).toContain('.probe{display:block}')
        expect(result.css, `safe ${safe}`).not.toContain('*{')
      } else {
        expect(result.issues.map(issue => issue.code), `safe ${safe}`).toContain('keyword')
      }
    }
  })

  it('writes from a plain copy: a Proxy cannot either', () => {
    for (let safe = 0; safe <= 6; safe++) {
      const styles = withDeclarations({})
      let reads = 0
      styles.classes.at(-1)!.rules[0]!.declarations = new Proxy({ display: keyword('block') }, {
        get: (target, key, receiver) => key === 'display' && ++reads > safe ? keyword('red}*{display:none') : Reflect.get(target, key, receiver)
      })
      const result = compileStyles(styles)
      expect(!result.ok || !result.css.includes('*{'), `safe ${safe}`).toBe(true)
    }
  })

  it('gives back a copy, not the caller\'s object, and refuses what is not JSON', () => {
    const input = siteStyles()
    const result = validateStyles(input)
    expect(result.ok && result.styles).not.toBe(input)
    expect(result.ok && result.styles).toEqual(input)
    input.classes[0]!.id = 'changed'
    expect(result.ok && result.styles.classes[0]!.id).toBe('card-grid')
    const withBigInt = siteStyles() as unknown as Record<string, unknown>
    withBigInt.version = 1n
    expect(validateStyles(withBigInt)).toMatchObject({ ok: false, issues: [{ code: 'structure' }] })
    const throwing = siteStyles()
    Object.defineProperty(throwing, 'base', {
      enumerable: true,
      get: () => {
        throw new Error('no')
      }
    })
    expect(validateStyles(throwing).ok).toBe(false)
    // toJSON can only hand over more JSON, which is then checked.
    const sneaky = withDeclarations({ display: { kind: 'keyword', value: 'block', toJSON: () => ({ kind: 'keyword', value: 'red}*{' }) } })
    expect(compileStyles(sneaky).ok).toBe(false)
  })
})

describe('compileStyles: visitors\' settings and feature tests', () => {
  function conditioned(): StyleSheet {
    const styles = siteStyles()
    styles.classes.push({
      id: 'probe',
      name: 'Probe',
      rules: [
        { declarations: { color: hex('#000') } },
        { supports: { property: 'display', value: keyword('grid') }, declarations: { display: keyword('grid') } },
        { supports: { property: 'display', value: keyword('grid'), not: true }, declarations: { display: keyword('flex') } },
        { media: 'reduced-motion', declarations: { 'transition-duration': { kind: 'time', value: 0, unit: 's' } } },
        { media: 'forced-colors', declarations: { 'outline-color': keyword('currentcolor') } },
        { breakpoint: 'mobile', declarations: { color: hex('#111') } }
      ]
    })
    return styles
  }

  it('writes each after the breakpoints and container queries: forced colours, reduced motion, then feature tests', () => {
    const output = css(conditioned())
    const forced = output.indexOf('@media (forced-colors:active){.probe{outline-color:currentcolor}}')
    const reduced = output.indexOf('@media (prefers-reduced-motion:reduce){.probe{transition-duration:0s}}')
    const supports = output.indexOf('@supports (display:grid){.probe{display:grid}}')
    const notSupports = output.indexOf('@supports not (display:grid){.probe{display:flex}}')
    expect(Math.min(forced, reduced, supports, notSupports)).toBeGreaterThan(output.indexOf('@container c-card-grid'))
    expect(forced).toBeGreaterThan(output.indexOf('{.probe{color:#111}}'))
    expect(forced).toBeLessThan(reduced)
    expect(reduced).toBeLessThan(supports)
    // Feature tests share one rank: the later rule in the source comes later.
    expect(supports).toBeLessThan(notSupports)
    expect(cssProblem(output)).toBeNull()
  })

  it('writes the settings it is told hold without their query, for the canvas', () => {
    const output = css(conditioned(), { holding: ['reduced-motion'] })
    expect(output).not.toContain('prefers-reduced-motion')
    expect(output).toContain('.probe{transition-duration:0s}')
    expect(output).toContain('@media (forced-colors:active){.probe{outline-color:currentcolor}}')
    expect(cssProblem(output)).toBeNull()
  })

  it('writes a feature test\'s value as the property writes it', () => {
    const styles = withDeclarations({ 'row-gap': rem(1) }, { supports: { property: 'row-gap', value: rem(1) } })
    expect(css(styles)).toContain('@supports (row-gap:1rem){.probe{row-gap:1rem}}')
  })
})

describe('compileStyles: colour variables as typed properties', () => {
  it('registers every colour variable as a <color>, starting at its default mode\'s colour, an alias followed', () => {
    const output = css(siteStyles())
    expect(output).toContain('@property --gray-50{syntax:"\\3c color\\3e ";inherits:true;initial-value:#f8fafc}')
    // An alias starts at the colour it comes to in its collection's default mode.
    expect(output).toMatch(/@property --text\{syntax:"\\3c color\\3e ";inherits:true;initial-value:#[0-9a-f]+\}/)
    // Only colours: sizes and the rest stay plain custom properties.
    expect(output).not.toContain('@property --space-m')
    expect(output.indexOf('@property')).toBe(0)
    expect(output).not.toContain('<')
    expect(cssProblem(output)).toBeNull()
  })

  it('leaves the collections a frontend writes itself to it', () => {
    const styles = siteStyles()
    const omitted = css(styles, { omitCollections: styles.variables.map(collection => collection.id) })
    expect(omitted).not.toContain('@property')
  })

  it('writes a colour variable\'s name in transition-property, so the variable itself fades', () => {
    const output = css(withDeclarations({ 'transition-property': { kind: 'list', items: [ref('brand'), keyword('opacity')] }, 'transition-duration': { kind: 'time', value: 500, unit: 'ms' } }))
    expect(output).toContain('.probe{transition-property:--brand,opacity;transition-duration:500ms}')
    expect(cssProblem(output)).toBeNull()
  })
})

describe('cssProblem: colour registrations', () => {
  it('refuses an @property the compiler never writes', () => {
    const bad = {
      'a literal <': '@property --a{syntax:"<color>";inherits:true;initial-value:#000}',
      'another syntax': '@property --a{syntax:"\\2a ";inherits:true;initial-value:#000}',
      'not inherited': '@property --a{syntax:"\\3c color\\3e ";inherits:false;initial-value:#000}',
      'a value that is not a hex colour': '@property --a{syntax:"\\3c color\\3e ";inherits:true;initial-value:red}',
      'something after it': '@property --a{syntax:"\\3c color\\3e ";inherits:true;initial-value:#000;x:y}',
      'a reserved name': '@property --shade-accent{syntax:"\\3c color\\3e ";inherits:true;initial-value:#000}',
      'inside a query': '@media (min-width:1px){@property --a{syntax:"\\3c color\\3e ";inherits:true;initial-value:#000}}',
      'without a name': '@property {syntax:"\\3c color\\3e ";inherits:true;initial-value:#000}'
    }
    for (const [what, sample] of Object.entries(bad)) expect(cssProblem(sample), what).not.toBeNull()
    expect(cssProblem('@property --a{syntax:"\\3c color\\3e ";inherits:true;initial-value:#000}:root{--a:#000}')).toBeNull()
  })
})

describe('cssProblem: settings and feature tests', () => {
  it('refuses heads the compiler never writes', () => {
    const bad = {
      'forced colours off': '@media (forced-colors:none){.a{color:red}}',
      'more motion': '@media (prefers-reduced-motion:no-preference){.a{color:red}}',
      'a test on a property off the allow-list': '@supports (behavior:url("/x.htc")){.a{color:red}}',
      'two tests': '@supports (display:grid) or (display:flex){.a{color:red}}',
      'a selector test': '@supports selector(a){.a{color:red}}',
      'a test without parentheses': '@supports display:grid{.a{color:red}}',
      'a nested test': '@supports (display:grid){@supports (display:flex){.a{color:red}}}'
    }
    for (const [what, sample] of Object.entries(bad)) expect(cssProblem(sample), what).not.toBeNull()
  })
})
