import { describe, expect, it } from 'vitest'
import { compileStyles } from '../src/compile.ts'
import { cssName, INHERITED, MAX_DEPTH, PROPERTIES, propertySpec, ROTATE_AXES, type PropertySpec } from '../src/properties.ts'
import { formatNumber, fluidCss, valueCss, type ValueContext } from '../src/serialize.ts'
import { siteStyles, valid, withDeclarations } from './testing/helpers.ts'
import { validateStyles } from '../src/validate.ts'
import { hex, keyword, num, px, ref, rem, type SingleValue, type StyleValue } from '../src/values.ts'

const context: ValueContext = { fluid: { minViewport: 375, maxViewport: 1440 }, resolveMedia: id => `/uploads/${id}.webp` }

/** A variable of each type in `siteStyles`. */
const VARIABLE_OF = { color: 'brand', size: 'space-m', radius: 'radius-m', font: 'font-body', shadow: 'shadow-s', number: 'one' } as const

/** One valid value of every kind `spec` takes. */
function samples(spec: PropertySpec): SingleValue[] {
  const out: SingleValue[] = []
  if (spec.keywords?.length) out.push(keyword(spec.keywords[0]!))
  if (spec.length) out.push({ kind: 'length', value: Math.max(spec.length.min ?? 1, 1), unit: spec.length.units[0]! })
  if (spec.number) out.push(num(spec.number.integer ? 2 : Math.min(spec.number.max ?? 1, Math.max(spec.number.min ?? 0.5, 0.5))))
  if (spec.fluid) out.push({ kind: 'fluid', min: rem(1), max: rem(2) })
  if (spec.calc) out.push({ kind: 'calc', left: { kind: 'length', value: 100, unit: spec.length!.units.at(-1)! }, operator: '-', right: px(96) })
  if (spec.color) out.push(hex('#123456'))
  if (spec.angle) out.push({ kind: 'angle', value: 45, unit: 'deg' })
  if (spec.time) out.push({ kind: 'time', value: 200, unit: 'ms' })
  if (spec.font) out.push({ kind: 'font', families: ['Inter', 'sans-serif'] })
  if (spec.shadow || spec.textShadow) out.push({ kind: 'shadow', layers: [{ x: px(0), y: px(2), blur: px(4), color: hex('#00000033') }] })
  if (spec.image) out.push({ kind: 'image', path: '/images/hero.webp' }, { kind: 'image', mediaId: '0b0e4f6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b' })
  if (spec.gradient) {
    out.push(
      { kind: 'gradient', angle: 90, stops: [{ color: hex('#fff') }, { color: ref('brand'), at: 100 }] },
      { kind: 'gradient', angle: 45, repeating: true, stops: [{ color: hex('#fff'), at: px(0) }, { color: hex('#eee'), at: px(8) }] },
      { kind: 'radial-gradient', shape: 'circle', stops: [{ color: hex('#e5e5e5'), at: px(1) }, { color: hex('#0000'), at: px(1) }] },
      { kind: 'radial-gradient', repeating: true, size: 'closest-side', position: { x: 25, y: 75 }, stops: [{ color: ref('brand') }, { color: hex('#fff'), at: 20 }] }
    )
  }
  if (spec.tracks) out.push({ kind: 'tracks', repeat: 'auto-fit', tracks: [{ kind: 'minmax', min: rem(16), max: { kind: 'length', value: 1, unit: 'fr' } }] })
  if (spec.placement) out.push({ kind: 'placement', start: 1, span: 2 })
  if (spec.ratio) out.push({ kind: 'ratio', width: 16, height: 9 })
  if (spec.string) out.push({ kind: 'string', value: 'New' })
  if (spec.areas) out.push({ kind: 'areas', rows: [['header', 'header'], ['side', 'main'], [null, 'main']] })
  if (spec.area) out.push({ kind: 'area', name: 'header' })
  if (spec.filter) {
    out.push({ kind: 'filter', functions: [
      { name: 'blur', radius: px(4) }, { name: 'brightness', amount: 1.2 }, { name: 'grayscale', amount: 1 },
      { name: 'hue-rotate', angle: { kind: 'angle', value: 90, unit: 'deg' } },
      { name: 'drop-shadow', x: px(0), y: px(2), blur: px(4), color: ref('brand') }
    ] })
  }
  if (spec.clip) {
    out.push(
      { kind: 'clip', shape: 'inset', top: px(0), right: px(0), bottom: { kind: 'length', value: 10, unit: '%' }, left: px(0), round: px(8) },
      { kind: 'clip', shape: 'circle', radius: { kind: 'length', value: 50, unit: '%' }, at: { x: { kind: 'length', value: 50, unit: '%' }, y: px(20) } },
      { kind: 'clip', shape: 'ellipse', rx: 'farthest-side', ry: rem(4) },
      { kind: 'clip', shape: 'polygon', points: [{ x: px(0), y: px(0) }, { x: { kind: 'length', value: 100, unit: '%' }, y: px(0) }, { x: { kind: 'length', value: 50, unit: '%' }, y: { kind: 'length', value: 100, unit: '%' } }] }
    )
  }
  // `space-m` is in rem: a property that takes pixels only reads a size variable in pixels (its own test).
  for (const type of spec.vars ?? []) if (type !== 'size' || !spec.length || spec.length.units.includes('rem')) out.push(ref(VARIABLE_OF[type]))
  return out
}

/** A value of a kind `spec` doesn't take, for the refusals. */
function foreign(spec: PropertySpec): StyleValue {
  if (!spec.color) return hex('#ff0000')
  if (!spec.image) return { kind: 'image', path: '/a.png' }
  return { kind: 'ratio', width: 1, height: 1 }
}

describe('the property allow-list', () => {
  const names = Object.keys(PROPERTIES)

  it('has only longhands of real CSS properties, in lowercase', () => {
    for (const name of names) expect(name, name).toMatch(/^[a-z]+(-[a-z]+)*$/)
    for (const shorthand of ['margin', 'padding', 'border', 'background', 'font', 'gap', 'inset', 'flex', 'transition', 'outline', 'text-decoration', 'border-radius', 'grid', 'container']) {
      expect(propertySpec(shorthand), shorthand).toBeUndefined()
    }
  })

  it('reads specs by own key only', () => {
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(propertySpec(name)).toBeUndefined()
  })

  it.each(names)('%s takes every kind its entry lists and compiles each', (name) => {
    const spec = PROPERTIES[name]!
    const values: StyleValue[] = samples(spec)
    // A list of two of the first sample that may stand in a list (`none` stands alone).
    const listItem = samples(spec).find(sample => !(sample.kind === 'keyword' && sample.value === 'none'))
      ?? keyword(spec.keywords!.find(word => word !== 'none')!)
    // A turn about an axis is that axis and an angle.
    if (spec.list) values.push(spec.axis ? { kind: 'list', items: [keyword(spec.axis[0]!), { kind: 'angle', value: 45, unit: 'deg' }] } : { kind: 'list', items: [listItem, listItem] })
    expect(values.length).toBeGreaterThan(0)
    for (const value of values) {
      const rule = spec.string ? { pseudo: 'before' } : {}
      const result = compileStyles(withDeclarations({ [name]: value }, rule), { resolveMedia: context.resolveMedia })
      expect(result.ok, `${name}: ${JSON.stringify(value)} ${result.ok ? '' : JSON.stringify(result.issues)}`).toBe(true)
      if (result.ok) expect(result.css).toContain(`${cssName(name)}:${valueCss(value, name, context)}`)
    }
  })

  it.each(names)('%s refuses a kind it does not take, and an unknown keyword', (name) => {
    const spec = PROPERTIES[name]!
    const rule = spec.string ? { pseudo: 'before' } : {}
    expect(validateStyles(withDeclarations({ [name]: foreign(spec) }, rule)).ok, name).toBe(false)
    expect(validateStyles(withDeclarations({ [name]: keyword('red;}body{color:red') }, rule)).ok, name).toBe(false)
    if (!spec.list) expect(validateStyles(withDeclarations({ [name]: { kind: 'list', items: samples(spec).slice(0, 1) } }, rule)).ok, name).toBe(false)
  })

  it('takes inherit, initial and unset everywhere, but not inside a list or in a variable', () => {
    for (const global of ['inherit', 'initial', 'unset']) {
      expect(validateStyles(withDeclarations({ color: keyword(global) })).ok).toBe(true)
      expect(validateStyles(withDeclarations({ translate: { kind: 'list', items: [keyword(global), px(1)] } })).ok).toBe(false)
    }
    const styles = siteStyles()
    styles.variables[0]!.variables.push({ name: 'x', type: 'color', values: { light: keyword('inherit') } })
    expect(validateStyles(styles).ok).toBe(false)
  })
})

describe('the text outline', () => {
  /** The sample site with a size variable of `value`, used by a heading's outline. */
  const withStrokeVariable = (value: StyleValue) => {
    const styles = withDeclarations({ 'text-stroke-width': ref('stroke'), 'text-stroke-color': ref('brand'), 'color': keyword('transparent') })
    styles.variables[1]!.variables.push({ name: 'stroke', type: 'size', values: { light: value } })
    return styles
  }

  it('is written as the prefixed properties every browser supports', () => {
    const result = compileStyles(withDeclarations({ 'color': keyword('transparent'), 'text-stroke-width': px(2), 'text-stroke-color': hex('#2563eb') }))
    expect(result.ok && result.css).toContain('{color:transparent;-webkit-text-stroke-width:2px;-webkit-text-stroke-color:#2563eb}')
    const variables = compileStyles(withStrokeVariable(px(1)))
    expect(variables.ok && variables.css).toContain('-webkit-text-stroke-width:var(--stroke);-webkit-text-stroke-color:var(--brand)')
  })

  it('takes 0 to 8 pixels, or a size variable that comes to that', () => {
    for (const ok of [px(0), px(1.5), px(8), keyword('inherit')]) expect(validateStyles(withDeclarations({ 'text-stroke-width': ok })).ok, JSON.stringify(ok)).toBe(true)
    for (const no of [px(-1), px(8.5), rem(0.125), { kind: 'length', value: 1, unit: 'em' }, { kind: 'length', value: 10, unit: '%' }, keyword('thin'), { kind: 'fluid', min: px(1), max: px(2) }] as StyleValue[]) {
      expect(validateStyles(withDeclarations({ 'text-stroke-width': no })).ok, JSON.stringify(no)).toBe(false)
    }
    expect(validateStyles(withStrokeVariable(px(2))).ok).toBe(true)
    expect(validateStyles(withStrokeVariable(px(12))).ok).toBe(false)
    expect(validateStyles(withStrokeVariable(rem(0.125))).ok).toBe(false)
  })

  it('takes a colour, a colour variable, transparent or currentcolor for its colour', () => {
    for (const ok of [hex('#fff'), ref('brand'), keyword('transparent'), keyword('currentcolor')]) expect(validateStyles(withDeclarations({ 'text-stroke-color': ok })).ok).toBe(true)
    expect(validateStyles(withDeclarations({ 'text-stroke-color': ref('space-m') })).ok).toBe(false)
    expect(validateStyles(withDeclarations({ 'text-stroke-color': px(1) })).ok).toBe(false)
  })

  it('sits beside the text colour, is inherited as CSS has it, and is experimental', () => {
    const names = Object.keys(PROPERTIES)
    expect(names.slice(names.indexOf('color'), names.indexOf('color') + 3)).toEqual(['color', 'text-stroke-width', 'text-stroke-color'])
    for (const name of ['text-stroke-width', 'text-stroke-color']) {
      expect(PROPERTIES[name]).toMatchObject({ group: 'typography', experimental: true })
      expect(INHERITED.has(name)).toBe(true)
    }
    expect(Object.entries(PROPERTIES).filter(([, spec]) => spec.css).map(([name, spec]) => [name, spec.css])).toEqual([
      ['text-stroke-width', '-webkit-text-stroke-width'],
      ['text-stroke-color', '-webkit-text-stroke-color']
    ])
  })
})

describe('3D transforms', () => {
  const angle = (value: number) => ({ kind: 'angle', value, unit: 'deg' }) as const
  const turn = (axis: string, value = 45): StyleValue => ({ kind: 'list', items: [keyword(axis), angle(value)] })
  const move = (...items: SingleValue[]): StyleValue => ({ kind: 'list', items })

  it('turns about an axis: x, y or z, then an angle', () => {
    for (const axis of ROTATE_AXES) expect(validateStyles(withDeclarations({ rotate: turn(axis) })).ok, axis).toBe(true)
    expect(validateStyles(withDeclarations({ rotate: angle(30) })).ok).toBe(true)
    const result = compileStyles(withDeclarations({ rotate: turn('x', 55) }))
    expect(result.ok && result.css).toContain('{rotate:x 55deg}')
    // An angle then an axis, two angles, an axis alone, another axis, an angle out of range.
    for (const no of [
      move(angle(45), keyword('x')),
      move(angle(45), angle(45)),
      keyword('x'),
      move(keyword('x')),
      turn('w'),
      turn('none'),
      turn('inherit'),
      turn('y', 3601),
      move(keyword('x'), px(4))
    ]) expect(validateStyles(withDeclarations({ rotate: no })).ok, JSON.stringify(no)).toBe(false)
  })

  it('moves towards the viewer by a third length, never a percentage', () => {
    for (const ok of [move(px(0), px(0), px(40)), move({ kind: 'length', value: -50, unit: '%' }, px(0), rem(-2)), move(px(0), px(0), px(MAX_DEPTH))]) {
      expect(validateStyles(withDeclarations({ translate: ok })).ok, JSON.stringify(ok)).toBe(true)
    }
    const result = compileStyles(withDeclarations({ translate: move(px(0), px(-8), px(120)) }))
    expect(result.ok && result.css).toContain('{translate:0px -8px 120px}')
    for (const no of [
      move(px(0), px(0), { kind: 'length', value: 10, unit: '%' }),
      move(px(0), px(0), px(MAX_DEPTH + 1)),
      move(px(0), px(0), { kind: 'calc', left: px(1), operator: '+', right: rem(1) }),
      move(px(0), px(0), ref('space-m')),
      move(px(0), px(0), px(1), px(1))
    ]) expect(validateStyles(withDeclarations({ translate: no })).ok, JSON.stringify(no)).toBe(false)
  })

  it('sets a perspective and its origin on a parent, how its children keep depth, and whether backs show', () => {
    const result = compileStyles(withDeclarations({
      'perspective': px(1200),
      'perspective-origin': { kind: 'list', items: [keyword('center'), keyword('top')] },
      'transform-style': keyword('preserve-3d'),
      'backface-visibility': keyword('hidden')
    }))
    expect(result.ok && result.css).toContain('{perspective:1200px;perspective-origin:center top;transform-style:preserve-3d;backface-visibility:hidden}')
    for (const ok of [px(0), px(MAX_DEPTH), rem(60), keyword('none'), ref('space-m')]) expect(validateStyles(withDeclarations({ perspective: ok })).ok, JSON.stringify(ok)).toBe(true)
    for (const no of [px(-1), px(MAX_DEPTH + 1), { kind: 'length', value: 50, unit: '%' }, num(800)] as StyleValue[]) {
      expect(validateStyles(withDeclarations({ perspective: no })).ok, JSON.stringify(no)).toBe(false)
    }
    expect(validateStyles(withDeclarations({ 'transform-style': keyword('preserve') })).ok).toBe(false)
    expect(validateStyles(withDeclarations({ 'backface-visibility': keyword('collapse') })).ok).toBe(false)
  })

  it('marks the new properties experimental, beside the transforms', () => {
    const names = Object.keys(PROPERTIES)
    const from = names.indexOf('transform-origin')
    expect(names.slice(from, from + 5)).toEqual(['transform-origin', 'perspective', 'perspective-origin', 'transform-style', 'backface-visibility'])
    for (const name of names.slice(from + 1, from + 5)) expect(PROPERTIES[name], name).toMatchObject({ group: 'effects', experimental: true })
    for (const name of names.slice(from + 1, from + 5)) expect(INHERITED.has(name), name).toBe(false)
  })
})

describe('the mask', () => {
  const fade = { kind: 'gradient', angle: 180, stops: [{ color: hex('#000') }, { color: hex('#0000'), at: 100 }] } as const
  const glow = { kind: 'radial-gradient', shape: 'circle', size: 'closest-side', position: { x: 30, y: 40 }, stops: [{ color: ref('brand') }, { color: hex('#0000'), at: 100 }] } as const

  it('is written as the standard properties, a linear or a radial gradient with its size, place and repeat', () => {
    const result = compileStyles(withDeclarations({
      'mask-image': fade,
      'mask-size': { kind: 'list', items: [{ kind: 'length', value: 100, unit: '%' }, px(200)] },
      'mask-position': { kind: 'list', items: [keyword('center'), keyword('top')] },
      'mask-repeat': keyword('no-repeat')
    }))
    expect(result.ok && result.css).toContain('{mask-image:linear-gradient(180deg,#000,#0000 100%);mask-size:100% 200px;mask-position:center top;mask-repeat:no-repeat}')
    expect(result.ok && result.css).not.toContain('-webkit-mask')
    const radial = compileStyles(withDeclarations({ 'mask-image': glow }))
    expect(radial.ok && radial.css).toContain('{mask-image:radial-gradient(circle closest-side at 30% 40%,var(--brand),#0000 100%)}')
  })

  it('takes none or a gradient whose colours are colours or colour variables, never an image or a url', () => {
    for (const ok of [keyword('none'), fade, glow, { ...fade, repeating: true }] as StyleValue[]) expect(validateStyles(withDeclarations({ 'mask-image': ok })).ok, JSON.stringify(ok)).toBe(true)
    for (const no of [
      { kind: 'image', path: '/images/mask.svg' },
      { kind: 'image', mediaId: '0b0e4f6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b' },
      { kind: 'image', url: 'data:image/svg+xml,<svg/>' },
      keyword('url(data:image/svg+xml,x)'),
      { kind: 'string', value: 'url(/a.svg)' },
      { kind: 'gradient', angle: 90, stops: [{ color: ref('space-m') }, { color: hex('#000') }] },
      { kind: 'list', items: [fade, fade] }
    ] as StyleValue[]) expect(validateStyles(withDeclarations({ 'mask-image': no })).ok, JSON.stringify(no)).toBe(false)
  })

  it('takes the values its background twins take for size, place and repeat', () => {
    for (const [mask, background] of [['mask-size', 'background-size'], ['mask-position', 'background-position'], ['mask-repeat', 'background-repeat']] as const) {
      const { group: _mask, experimental: _experimental, ...own } = PROPERTIES[mask]!
      const { group: _background, ...twin } = PROPERTIES[background]!
      expect(own, mask).toEqual(twin)
    }
    expect(validateStyles(withDeclarations({ 'mask-size': { kind: 'list', items: [keyword('cover'), px(32)] } })).ok).toBe(false)
    expect(validateStyles(withDeclarations({ 'mask-position': { kind: 'list', items: [keyword('top'), px(10)] } })).ok).toBe(false)
  })

  it('is its own group, after the effects, not inherited, and experimental', () => {
    const names = Object.keys(PROPERTIES)
    const masks = names.filter(name => PROPERTIES[name]!.group === 'mask')
    expect(masks).toEqual(['mask-image', 'mask-size', 'mask-position', 'mask-repeat'])
    expect(names.indexOf('mask-image')).toBe(names.indexOf('clip-path') + 1)
    for (const name of masks) {
      expect(PROPERTIES[name], name).toMatchObject({ experimental: true })
      expect(PROPERTIES[name]!.css, name).toBeUndefined()
      expect(INHERITED.has(name), name).toBe(false)
    }
  })
})

describe('values as CSS', () => {
  const css = (value: StyleValue, property = 'width') => valueCss(value, property, context)

  it('writes numbers with four decimals at most, no exponent, no leading zero, no -0', () => {
    expect(formatNumber(0.5)).toBe('.5')
    expect(formatNumber(-0.25)).toBe('-.25')
    expect(formatNumber(1 / 3)).toBe('.3333')
    expect(formatNumber(-0.00001)).toBe('0')
    expect(formatNumber(100000)).toBe('100000')
    expect(formatNumber(0.0001)).toBe('.0001')
  })

  it('writes every kind', () => {
    expect(css(px(12))).toBe('12px')
    expect(css({ kind: 'length', value: 50, unit: '%' })).toBe('50%')
    expect(css(num(1.5))).toBe('1.5')
    expect(css({ kind: 'angle', value: -90, unit: 'deg' })).toBe('-90deg')
    expect(css({ kind: 'time', value: 0.2, unit: 's' })).toBe('.2s')
    expect(css(hex('#AbCdEf'))).toBe('#abcdef')
    expect(css(keyword('fit-content'))).toBe('fit-content')
    expect(css(ref('space-m'))).toBe('var(--space-m)')
    expect(css({ kind: 'font', families: ['Segoe UI', 'Inter', '-apple-system', 'system-ui', 'sans-serif'] })).toBe('"Segoe UI","Inter",-apple-system,system-ui,sans-serif')
    expect(css({ kind: 'shadow', layers: [{ x: px(0), y: px(1), color: hex('#000') }, { x: px(0), y: px(4), blur: px(8), spread: px(-2), color: ref('brand'), inset: true }] }))
      .toBe('0px 1px #000,inset 0px 4px 8px -2px var(--brand)')
    // A spread without a blur writes the blur as zero, so the spread stays in its place.
    expect(css({ kind: 'shadow', layers: [{ x: px(1), y: px(2), spread: px(3), color: hex('#000') }] })).toBe('1px 2px 0px 3px #000')
    expect(css({ kind: 'image', path: '/images/hero.webp' })).toBe('url("/images/hero.webp")')
    expect(css({ kind: 'image', mediaId: 'abc' })).toBe('url("/uploads/abc.webp")')
    expect(css({ kind: 'gradient', angle: 180, stops: [{ color: hex('#fff'), at: 0 }, { color: ref('brand'), at: 100 }] })).toBe('linear-gradient(180deg,#fff 0%,var(--brand) 100%)')
    expect(css({ kind: 'gradient', angle: 45, repeating: true, stops: [{ color: hex('#fff') }, { color: hex('#eee'), at: rem(0.5) }] })).toBe('repeating-linear-gradient(45deg,#fff,#eee .5rem)')
    expect(css({ kind: 'radial-gradient', stops: [{ color: hex('#fff') }, { color: hex('#000') }] })).toBe('radial-gradient(#fff,#000)')
    expect(css({ kind: 'radial-gradient', shape: 'circle', stops: [{ color: hex('#E5E5E5'), at: px(1) }, { color: hex('#0000'), at: px(1) }] })).toBe('radial-gradient(circle,#e5e5e5 1px,#0000 1px)')
    expect(css({ kind: 'radial-gradient', size: 'closest-side', position: { x: 0, y: 100 }, stops: [{ color: hex('#fff') }, { color: hex('#000'), at: 50 }] })).toBe('radial-gradient(closest-side at 0% 100%,#fff,#000 50%)')
    expect(css({ kind: 'radial-gradient', repeating: true, shape: 'ellipse', size: 'farthest-corner', position: { x: 50, y: 50 }, stops: [{ color: hex('#fff') }, { color: hex('#000'), at: px(10) }] }))
      .toBe('repeating-radial-gradient(ellipse farthest-corner at 50% 50%,#fff,#000 10px)')
    // A centre that follows the pointer: the runtime's properties, at rest where the design put it without them.
    expect(css({ kind: 'radial-gradient', shape: 'circle', position: 'pointer', rest: { x: 72, y: 34 }, stops: [{ color: ref('brand') }, { color: hex('#0000'), at: 70 }] }))
      .toBe('radial-gradient(circle at var(--shade-pointer-x,72%) var(--shade-pointer-y,34%),var(--brand),#0000 70%)')
    expect(css({ kind: 'radial-gradient', position: 'pointer', stops: [{ color: hex('#fff') }, { color: hex('#000') }] }))
      .toBe('radial-gradient(at var(--shade-pointer-x,50%) var(--shade-pointer-y,50%),#fff,#000)')
    expect(css({ kind: 'calc', left: { kind: 'length', value: 100, unit: '%' }, operator: '-', right: px(96) })).toBe('calc(100% - 96px)')
    expect(css({ kind: 'calc', left: rem(1), operator: '+', right: { kind: 'length', value: 2, unit: 'vw' } })).toBe('calc(1rem + 2vw)')
    expect(css({ kind: 'tracks', tracks: [{ kind: 'length', value: 1, unit: 'fr' }, { kind: 'length', value: 2, unit: 'fr' }, keyword('auto')] })).toBe('1fr 2fr auto')
    expect(css({ kind: 'tracks', repeat: 3, tracks: [{ kind: 'minmax', min: keyword('min-content'), max: { kind: 'length', value: 1, unit: 'fr' } }] })).toBe('repeat(3,minmax(min-content,1fr))')
    expect(css({ kind: 'placement', start: 1, end: -1 })).toBe('1/-1')
    expect(css({ kind: 'placement', span: 2 })).toBe('span 2')
    expect(css({ kind: 'placement', start: 2, span: 3 })).toBe('2/span 3')
    expect(css({ kind: 'placement', start: 3 })).toBe('3')
    expect(css({ kind: 'placement', end: -1 })).toBe('-1')
    expect(css({ kind: 'ratio', width: 16, height: 9 })).toBe('16/9')
    expect(css({ kind: 'list', items: [px(4), { kind: 'length', value: -50, unit: '%' }] }, 'translate')).toBe('4px -50%')
    expect(css({ kind: 'list', items: [keyword('opacity'), keyword('translate')] }, 'transition-property')).toBe('opacity,translate')
    expect(css({ kind: 'list', items: [px(32), px(32)] }, 'background-size')).toBe('32px 32px')
    expect(css({ kind: 'list', items: [keyword('left'), px(10)] }, 'transform-origin')).toBe('left 10px')
    expect(css({ kind: 'areas', rows: [['header', 'header'], [null, 'main']] }, 'grid-template-areas')).toBe('"header header" ". main"')
    expect(css({ kind: 'area', name: 'main' }, 'grid-area')).toBe('main')
    expect(css({ kind: 'filter', functions: [
      { name: 'blur', radius: rem(0.5) }, { name: 'contrast', amount: 1.25 }, { name: 'sepia', amount: 0.5 },
      { name: 'hue-rotate', angle: { kind: 'angle', value: 0.5, unit: 'turn' } },
      { name: 'drop-shadow', x: px(0), y: px(2), color: hex('#00000033') }
    ] }, 'filter')).toBe('blur(.5rem) contrast(1.25) sepia(.5) hue-rotate(.5turn) drop-shadow(0px 2px #00000033)')
    expect(css({ kind: 'clip', shape: 'inset', top: px(0), right: px(0), bottom: { kind: 'length', value: 10, unit: '%' }, left: px(0), round: px(8) }, 'clip-path')).toBe('inset(0px 0px 10% 0px round 8px)')
    expect(css({ kind: 'clip', shape: 'circle' }, 'clip-path')).toBe('circle()')
    expect(css({ kind: 'clip', shape: 'circle', radius: 'farthest-side', at: { x: px(10), y: px(20) } }, 'clip-path')).toBe('circle(farthest-side at 10px 20px)')
    // An ellipse takes both radii or neither: a missing one is CSS's default.
    expect(css({ kind: 'clip', shape: 'ellipse', rx: rem(4) }, 'clip-path')).toBe('ellipse(4rem closest-side)')
    expect(css({ kind: 'clip', shape: 'polygon', points: [{ x: px(0), y: px(0) }, { x: px(10), y: px(0) }, { x: px(5), y: px(10) }] }, 'clip-path')).toBe('polygon(0px 0px,10px 0px,5px 10px)')
    expect(css({ kind: 'shadow', layers: [{ x: px(1), y: px(1), blur: px(2), color: hex('#000') }] }, 'text-shadow')).toBe('1px 1px 2px #000')
  })

  it('writes a CSS string with everything but letters, digits and spaces escaped', () => {
    expect(css({ kind: 'string', value: 'Hi there' }, 'content')).toBe('"Hi there"')
    expect(css({ kind: 'string', value: '"}</style><script>' }, 'content')).toBe('"\\22 \\7d \\3c \\2f style\\3e \\3c script\\3e "')
    expect(css({ kind: 'string', value: '→ ✓' }, 'content')).toBe('"\\2192  \\2713 "')
    expect(css({ kind: 'string', value: '\\' }, 'content')).toBe('"\\5c "')
  })

  it('writes a fluid value as clamp() over the viewport range, growing or shrinking', () => {
    // 16px at 375px wide to 32px at 1440px: 16 / 1065 px per px.
    expect(fluidCss({ kind: 'fluid', min: rem(1), max: rem(2) }, context.fluid)).toBe('clamp(1rem,.6479rem + 1.5023vw,2rem)')
    expect(fluidCss({ kind: 'fluid', min: px(20), max: px(40), minViewport: 400, maxViewport: 1200 }, context.fluid)).toBe('clamp(20px,.625rem + 2.5vw,40px)')
    expect(fluidCss({ kind: 'fluid', min: rem(3), max: rem(2), minViewport: 400, maxViewport: 1200 }, context.fluid)).toBe('clamp(2rem,3.5rem - 2vw,3rem)')
    expect(fluidCss({ kind: 'fluid', min: rem(1), max: px(16) }, context.fluid)).toBe('1rem')
  })

  it('leaves out an image whose media no longer resolves, or resolves to an unsafe address', () => {
    expect(valueCss({ kind: 'image', mediaId: 'gone' }, 'background-image', { ...context, resolveMedia: () => null })).toBeNull()
    for (const url of ['javascript:alert(1)', 'data:image/svg+xml,<svg>', '//evil.example/a.png', 'http:/example.com/a.png', '/a.png") ; x', '/a b.png', '/a\\b.png', '/a\'.png', '/a(1).png', '/../secret']) {
      expect(valueCss({ kind: 'image', mediaId: 'x' }, 'background-image', { ...context, resolveMedia: () => url }), url).toBeNull()
    }
    expect(valueCss({ kind: 'image', mediaId: 'x' }, 'background-image', { ...context, resolveMedia: () => 'https://cdn.example.com/media/a.webp?w=800' })).toBe('url("https://cdn.example.com/media/a.webp?w=800")')
    // The media library's address on a developer's machine is http; a path written in the styles stays on the site.
    expect(valueCss({ kind: 'image', mediaId: 'x' }, 'background-image', { ...context, resolveMedia: () => 'http://localhost:3000/uploads/a.webp' })).toBe('url("http://localhost:3000/uploads/a.webp")')
    expect(valueCss({ kind: 'image', path: 'http://example.com/a.png' }, 'background-image', context)).toBeNull()
  })

  it('checks the whole sample site', () => {
    expect(() => valid(siteStyles())).not.toThrow()
  })
})
