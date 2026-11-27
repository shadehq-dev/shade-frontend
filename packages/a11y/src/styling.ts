import {
  breakpointsInOrder,
  cascadeOrder,
  composite,
  contrastRatio,
  findVariable,
  NO_FOLD,
  isLargeText,
  islandKey,
  resolveColor,
  resolveValue,
  ruleApplies,
  sheetModes,
  supportsKey,
  WCAG_MINIMUMS,
  type ColorInput,
  type GradientValue,
  type LengthValue,
  type Mode,
  type RadialGradientValue,
  type Rgba,
  type State,
  type StyleContext,
  type StyleRule,
  type StyleSheet,
  type StyleValue
} from '@shadestack/styles'
import { ancestors, knownBlank, together } from './branches.ts'
import { isFocusable, isSet } from './content.ts'
import { show, type RuleContext } from './context.ts'
import { quote } from './report.ts'
import type { RenderedElement, RenderedNode, RenderedText } from './render.ts'
import { isHidden, literal, textIn, type Language } from './text.ts'

/*
 * What the styles (decision 0015) decide about accessibility: the contrast of every text against its background, and
 * a visible focus style on every interactive element.
 *
 * **Contrast** (WCAG 1.4.3, AA): for each text on the rendered page (and the text an input button or a filled-in
 * field shows), its colour and background are computed the way the browser would, from the classes and local styles
 * of the elements around it, through the same cascade (`cascadeOrder`, `ruleApplies`) the compiler writes: the colour
 * is inherited (`currentcolor` as a background is the text's own colour), the background is the first opaque one
 * going up, with see-through ones composited over it and the page's background below them all. It is computed:
 * - in **every mode** the styles have (light and dark), resolving variables per mode with `@shadestack/styles`' contrast
 *   helpers;
 * - at the base, at **every breakpoint**, under every container query that can hold there (a container of its
 *   class around the element), when the visitor asks for **reduced motion** and under each **feature test**
 *   (`@supports`) the styles have, each a condition that may hold; not under **forced colours** (Windows' high
 *   contrast), where the browser sets the colours, though the focus checks below count it;
 * - **on hover** (of the text and everything around it), **when checked** (a checkbox or radio and what holds one,
 *   such as a choice styled as a button) and **on keyboard focus** of each focusable element around it, where their
 *   styles change something.
 * A **gradient** (linear or radial, repeating or not) is read as its colours: its stops and points between them
 * (`GRADIENT_STEPS` per pair, fewer where a stop is see-through), each composited over what is below, and the worst
 * counts. Where the stops' places on the box can't be known (a stop at a length, a repeating gradient), every stretch
 * between two stops counts; a radial gradient's last colour, which fills the box beyond its ending shape, counts too.
 * When that would come to more than `MAX_BACKGROUNDS` colours, the background is unresolved before any is
 * composited. Text over a **background image** is checked against the colour below the image (what shows while it
 * loads, or when it doesn't), which must pass like any other, and a warning says to check the image itself by hand.
 * An **opacity** below 1 paints the element and what is inside it as one layer that shows at that opacity over what
 * is behind the element (`Fade`), so opacities around one another multiply; text faded out completely isn't checked.
 * A **filter**, backdrop filter or blend mode on the text or around it can't be computed: a warning to check it by
 * hand. A colour the checker can't resolve is a warning (decision 0015): its
 * contrast is checked by hand, and it never passes silently.
 * Large text (24px, or 18.66px bold; WCAG's definition) needs 3:1, other text 4.5:1. A font size the checker can't
 * turn into pixels (a viewport unit) counts as normal text, the stricter case, and a fluid size counts as its smallest.
 * Disabled controls are exempt, as WCAG has it. Texts that share their nearest element share its result, so the cost
 * is per element, not per text.
 *
 * **Outlined text** (`text-stroke-width`, `text-stroke-color`; both inherited, as CSS has them): text whose colour is
 * fully transparent and that has an outline is read by the outline's colour (its `currentcolor` is the transparent
 * fill), with the same 4.5:1 or 3:1. Such text with an outline thinner than 2px is an error of its own
 * (`text-outline-thin`), unless it is decoration: hidden from screen readers (`aria-hidden="true"` on it or around it)
 * and every word of it shown elsewhere on the page, in a text that isn't hidden and can show with it, in every language.
 * A word is letters and digits, in any case; a text the checker can't know (bound to an entry) shows no words for it.
 *
 * **Masked text** (`mask-image`, on the text's element or around it): where the mask's gradient is transparent nothing
 * shows, and where on the box that falls depends on the mask's size and place. So text under a mask whose gradient
 * has a fully transparent stop in some mode (or one the checker can't resolve) may be hidden: a warning to check it by
 * hand (`text-masked`), unless the text is hidden from screen readers (`aria-hidden="true"` on it or around it).
 *
 * **Focus** (WCAG 2.4.7): no style may take the focus outline away (`outline-style: none`, an `outline-width` of 0, a
 * transparent `outline-color`) without a focus style that shows something else (`focus-removed`, an error). An
 * interactive element whose styles change on hover, or that holds something whose styles change on hover (a card link
 * with a title that changes colour), should change visibly on focus too (the editor plan's rule: a designer who styles
 * hover should style focus); while the browser's focus ring stays, WCAG passes, so that is a warning (`focus-style`,
 * decision 0015).
 * A focus style counts only for what it changes and shows, compared with the same element without focus, in every
 * mode and under every condition: a transparent outline, a colour set to the one it already has, a border without a
 * style, a shadow with no colour, a gradient that shows only the colours already behind (or nothing: see-through), or
 * a text decoration set to its default (solid, auto, a link's underline) show nothing.
 */

/** A breakpoint, a container query, a visitor's setting, a feature test or the base: the conditions styles are computed under. */
interface Condition {
  context: StyleContext
  breakpoint?: string
  container?: string
  /** For a container query: its container's class. */
  containerClass?: string
  /** Under forced colours, where the browser sets the colours: no contrast is computed. */
  forced?: true
  /** For messages: ` at the Tablet breakpoint`. */
  where: string
}

/** The UA stylesheet's heading sizes (in `em`) and the tags it makes bold. */
const UA_SIZES: Readonly<Record<string, number>> = { h1: 2, h2: 1.5, h3: 1.17, h4: 1, h5: 0.83, h6: 0.67 }
const UA_BOLD = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'b', 'strong', 'th'])
const ROOT_PX = 16

const isKeyword = (value: StyleValue | undefined, ...keywords: string[]): boolean => value?.kind === 'keyword' && keywords.includes(value.value)
const GLOBAL = ['inherit', 'initial', 'unset']
const INHERITING = ['inherit', 'unset', 'currentcolor']

interface IndexedRule {
  rule: StyleRule
  /** Its place in the cascade. */
  at: number
}

/** The rules, declarations and conditions of one sheet, read for many elements. */
class StyleIndex {
  readonly conditions: Condition[]
  readonly modes: Mode[]
  /** The rules of each class and each local style (by `treeId nodeId`), in cascade order. */
  private readonly byClass = new Map<string, IndexedRule[]>()
  private readonly byLocal = new Map<string, IndexedRule[]>()
  private readonly containerClasses = new Set<string>()
  private readonly rules = new WeakMap<RenderedElement, IndexedRule[]>()
  private readonly computed = new WeakMap<RenderedElement, Map<string, ReadonlyMap<string, StyleValue>>>()
  private readonly above = new WeakMap<RenderedElement, ReadonlySet<string>>()
  private readonly applying = new WeakMap<StyleRule, Map<string, boolean>>()

  readonly styles: StyleSheet

  constructor(styles: StyleSheet) {
    this.styles = styles
    cascadeOrder(styles).forEach(({ source, rule }, at) => {
      if (rule.pseudo !== undefined) return
      const [map, key] = source.kind === 'class' ? [this.byClass, source.id] : [this.byLocal, localKey(source.treeId, source.nodeId)]
      let list = map.get(key)
      if (!list) map.set(key, list = [])
      list.push({ rule, at })
    })
    this.modes = sheetModes(styles)
    for (const query of styles.containers ?? []) this.containerClasses.add(query.container)
    this.conditions = [
      { context: {}, where: '' },
      ...breakpointsInOrder(styles).map(breakpoint => ({ context: { breakpoint: breakpoint.id }, breakpoint: breakpoint.id, where: ` at the ${breakpoint.label ?? breakpoint.id} breakpoint` })),
      ...(styles.containers ?? []).map(query => ({ context: { containers: [query.id] }, container: query.id, containerClass: query.container, where: ` under the container query ${query.label ?? query.id}` })),
      ...this.settingsAndTests(),
      ...this.islandStates()
    ]
  }

  /** The visitors' settings and the sheet's feature tests (each written once), in cascade order: each may hold. */
  private settingsAndTests(): Condition[] {
    const media = new Set<string>()
    const tests = new Set<string>()
    for (const { rule } of cascadeOrder(this.styles)) {
      if (rule.media) media.add(rule.media)
      if (rule.supports) tests.add(supportsKey(this.styles, rule.supports))
    }
    return [
      ...media.has('forced-colors') ? [{ context: { media: ['forced-colors' as const] }, forced: true as const, where: ' in forced colours (high contrast)' }] : [],
      ...media.has('reduced-motion') ? [{ context: { media: ['reduced-motion' as const] }, where: ' when the visitor asks for reduced motion' }] : [],
      ...[...tests].map(key => ({ context: { supports: [key] }, where: ` where the browser passes the feature test @supports ${key}` }))
    ]
  }

  /** The island's states rules are for (each once), in cascade order: each may hold, inside an island with that state. */
  private islandStates(): Condition[] {
    const keys = new Set<string>()
    for (const { rule } of cascadeOrder(this.styles)) if (rule.island) keys.add(islandKey(rule.island))
    return [...keys].map(key => ({ context: { islands: [key] }, where: ` while the island's state ${key.replace(':', ' is ')}` }))
  }

  /** The rules of an element's classes and local styles, on the element itself (not its pseudo-elements), in cascade order. */
  rulesOf(element: RenderedElement): readonly IndexedRule[] {
    let found = this.rules.get(element)
    if (!found) {
      const lists = [
        ...[...new Set(element.classes)].map(id => this.byClass.get(id)),
        ...element.local.map(([treeId, nodeId]) => this.byLocal.get(localKey(treeId, nodeId)))
      ].filter((list): list is IndexedRule[] => list !== undefined)
      found = lists.length === 1 ? lists[0]! : lists.flat().sort((a, b) => a.at - b.at)
      this.rules.set(element, found)
    }
    return found
  }

  /** The container classes on the elements around one (not on itself): the containers its container queries can ask. */
  containersAbove(element: RenderedElement): ReadonlySet<string> {
    let found = this.above.get(element)
    if (!found) {
      const parent = element.parent
      if (!parent) {
        found = EMPTY
      } else {
        const own = parent.classes.filter(id => this.containerClasses.has(id))
        const outer = this.containersAbove(parent)
        found = own.length ? new Set([...outer, ...own]) : outer
      }
      this.above.set(element, found)
    }
    return found
  }

  /** Whether a condition can hold for an element: a container query only inside a container of its class. */
  holds(element: RenderedElement, condition: number): boolean {
    const containerClass = this.conditions[condition]!.containerClass
    return containerClass === undefined || this.containersAbove(element).has(containerClass)
  }

  /** The winning declarations of an element under a condition, with these states holding. */
  declarations(element: RenderedElement, condition: number, states: readonly State[]): ReadonlyMap<string, StyleValue> {
    const at = this.holds(element, condition) ? condition : 0
    const key = `${at}|${states.join(',')}`
    let byKey = this.computed.get(element)
    if (!byKey) {
      byKey = new Map()
      this.computed.set(element, byKey)
    }
    const known = byKey.get(key)
    if (known) return known
    const out = new Map<string, StyleValue>()
    for (const { rule } of this.rulesOf(element)) {
      if (!this.applies(rule, at, states, key)) continue
      for (const [property, value] of Object.entries(rule.declarations)) out.set(property, value)
    }
    byKey.set(key, out)
    return out
  }

  /** `ruleApplies`, remembered per rule, condition and states: elements share their classes' rules. */
  private applies(rule: StyleRule, condition: number, states: readonly State[], key = `${condition}|${states.join(',')}`): boolean {
    let byKey = this.applying.get(rule)
    if (!byKey) {
      byKey = new Map()
      this.applying.set(rule, byKey)
    }
    let known = byKey.get(key)
    if (known === undefined) byKey.set(key, known = ruleApplies(this.styles, rule, { ...this.conditions[condition]!.context, states }))
    return known
  }

  /** Whether an element has a hover rule that sets something, under a condition (or under any, when null). */
  hovers(element: RenderedElement, condition: number | null): boolean {
    const at = condition === null ? null : this.holds(element, condition) ? condition : 0
    return this.rulesOf(element).some(({ rule }) => rule.state === 'hover' && Object.keys(rule.declarations).length > 0
      && (at === null || this.applies(rule, at, HOVERED)))
  }

  /** Whether an element has a rule for `state` (checked, selected, expanded, current) that sets something, under any condition. */
  checks(element: RenderedElement, state: State = 'checked'): boolean {
    return this.rulesOf(element).some(({ rule }) => rule.state === state && Object.keys(rule.declarations).length > 0)
  }

  /** The first condition (that can hold for `element`) and mode for which `test` is true, or null. */
  find(element: RenderedElement, test: (condition: number, modeAt: number, mode: Mode) => boolean): { condition: Condition, mode: Mode } | null {
    for (let condition = 0; condition < this.conditions.length; condition++) {
      if (condition > 0 && !this.holds(element, condition)) continue
      for (let modeAt = 0; modeAt < this.modes.length; modeAt++) {
        if (test(condition, modeAt, this.modes[modeAt]!)) return { condition: this.conditions[condition]!, mode: this.modes[modeAt]! }
      }
    }
    return null
  }
}

const EMPTY: ReadonlySet<string> = new Set()
const HOVERED: readonly State[] = ['hover']
const localKey = (treeId: string, nodeId: string) => `${treeId}\u0000${nodeId}`

/** The page's own colours: the options', else the theme's variables, else black on white. */
function pageColors(styles: StyleSheet, colors: { text?: ColorInput | undefined, background?: ColorInput | undefined } | undefined) {
  const variable = (name: string, fallback: string): ColorInput => findVariable(styles, name) ? { kind: 'var', name } : fallback
  return {
    text: colors?.text ?? variable('color-text', '#000000'),
    background: colors?.background ?? variable('color-background', '#ffffff')
  }
}

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 }

/** Whether a colour value is `currentcolor` (directly or through a variable): only then is the text's colour needed. */
const isCurrent = (styles: StyleSheet, value: ColorInput, mode: Mode): boolean => {
  if (typeof value === 'string') return false
  const at = resolved(styles, value, mode)
  return !!at && isKeyword(at, 'currentcolor')
}

/**
 * A value through its variables in `mode`, or null when it can't be resolved. An island's number is read at its
 * lowest end, the worst case for what the checker reads of one (an opacity, a font size, a weight).
 */
function resolved(styles: StyleSheet, value: StyleValue, mode: Mode): StyleValue | null {
  if (value.kind === 'var') return resolveValue(styles, value, mode).value
  if (value.kind !== 'state-number') return value
  if (value.unit === undefined) return { kind: 'number', value: value.min }
  return value.unit === 'deg' ? { kind: 'angle', value: value.min, unit: 'deg' } : { kind: 'length', value: value.min, unit: value.unit }
}

/** A length in pixels, given the parent's font size; null when it can't be known (a viewport unit, a keyword). */
function toPx(styles: StyleSheet, input: StyleValue, parent: number, mode: Mode): number | null {
  const value = resolved(styles, input, mode)
  if (!value) return null
  switch (value.kind) {
    case 'length':
      switch (value.unit) {
        case 'px': return value.value
        case 'rem': return value.value * ROOT_PX
        case 'em': return value.value * parent
        case '%': return value.value / 100 * parent
        default: return null
      }
    case 'fluid': return toPx(styles, value.min, parent, mode)
    case 'keyword':
      if (value.value === 'inherit' || value.value === 'unset') return parent
      if (value.value === 'initial') return ROOT_PX
      return null
    default: return null
  }
}

/**
 * A colour value in `mode`: `currentcolor` (directly or through a variable) is `current`; null when it can't be
 * resolved.
 */
function colorIn(styles: StyleSheet, value: ColorInput, mode: Mode, current: Rgba | null): Rgba | null {
  if (typeof value !== 'string') {
    const at = resolved(styles, value, mode)
    if (at && isKeyword(at, 'currentcolor')) return current
  }
  return resolveColor(styles, value, mode)
}

/** Points read between two opaque gradient stops, besides the stops: the worst colour may lie between them. */
const GRADIENT_STEPS = 8
/** Points read between two stops when one is see-through: each is composited over every colour below, so fewer. */
const SEE_THROUGH_STEPS = 4
/** The most background colours kept for one element (gradients over gradients multiply them); past it, unresolved. */
const MAX_BACKGROUNDS = 256

const mix = (a: Rgba, b: Rgba, t: number): Rgba => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: a.a + (b.a - a.a) * t })

/**
 * Where each stop sits, in percent, after CSS's fix-up: a first stop without a place is at 0 and a last one at 100,
 * a place before an earlier stop's is moved up to it, and stops without a place are spread evenly between their
 * neighbours.
 */
function stopPlaces(at: readonly (number | undefined)[]): number[] {
  const places: (number | undefined)[] = [...at]
  if (places[0] === undefined) places[0] = 0
  if (places[places.length - 1] === undefined) places[places.length - 1] = 100
  let highest = -Infinity
  for (let index = 0; index < places.length; index++) {
    if (places[index] === undefined) continue
    highest = Math.max(highest, places[index]!)
    places[index] = highest
  }
  for (let index = 1; index < places.length; index++) {
    if (places[index] !== undefined) continue
    let next = index
    while (places[next] === undefined) next++
    const from = places[index - 1]!
    const to = places[next]!
    for (let gap = index; gap < next; gap++) places[gap] = from + (to - from) * (gap - index + 1) / (next - index + 1)
  }
  return places as number[]
}

/**
 * The colours a gradient shows on its box (0 to 100%): each stretch between two stops that covers some of the box,
 * read at its ends and `GRADIENT_STEPS` (or `SEE_THROUGH_STEPS`) points along it, and the first and last stop's
 * colours where they fill the box's ends. A stop with no width (at the same place as its neighbours, or outside the
 * box) shows nothing, so an invisible extra stop doesn't count as a change.
 */
function gradientColors(stops: readonly Rgba[], at: readonly (number | undefined)[]): Rgba[] {
  if (stops.length < 2) return [...stops]
  const places = stopPlaces(at)
  const out: Rgba[] = []
  if (places[0]! > 0) out.push(stops[0]!)
  for (let index = 1; index < stops.length; index++) {
    const lo = places[index - 1]!
    const hi = places[index]!
    const from = Math.max(lo, 0)
    const to = Math.min(hi, 100)
    if (to <= from) continue
    const start = (from - lo) / (hi - lo)
    const end = (to - lo) / (hi - lo)
    const steps = stops[index - 1]!.a < 1 || stops[index]!.a < 1 ? SEE_THROUGH_STEPS : GRADIENT_STEPS
    for (let step = 0; step <= steps; step++) out.push(mix(stops[index - 1]!, stops[index]!, start + (end - start) * step / steps))
  }
  if (places[places.length - 1]! < 100) out.push(stops[stops.length - 1]!)
  return out
}

/** A stop's place in pixels (a root em and an em as 16), to tell when a stretch between two stops has no width. */
const stopPixels = (at: LengthValue) => at.unit === 'px' ? at.value : at.value * ROOT_PX

/**
 * The colours of a gradient whose stops' places on the box can't be known (a stop at a length, a repeating
 * gradient): every stop, and the points along each stretch between two of them that has a width. A stretch has none
 * when its second stop is at or before the first, both as percentages or both as lengths.
 */
function everyStretch(stops: readonly Rgba[], at: readonly (number | LengthValue | undefined)[]): Rgba[] {
  const out: Rgba[] = [...stops]
  for (let index = 1; index < stops.length; index++) {
    const from = at[index - 1]
    const to = at[index]
    const flat = typeof from === 'number' && typeof to === 'number'
      ? to <= from
      : typeof from === 'object' && typeof to === 'object' && stopPixels(to) <= stopPixels(from)
    if (flat) continue
    const steps = stops[index - 1]!.a < 1 || stops[index]!.a < 1 ? SEE_THROUGH_STEPS : GRADIENT_STEPS
    for (let step = 1; step < steps; step++) out.push(mix(stops[index - 1]!, stops[index]!, step / steps))
  }
  return out
}

/** The colours a linear or radial gradient shows on its box, its stops resolved to `stops`. */
function gradientValueColors(value: GradientValue | RadialGradientValue, stops: readonly Rgba[]): Rgba[] {
  const at = value.stops.map(stop => stop.at)
  if (value.repeating || at.some(place => typeof place === 'object')) return everyStretch(stops, at)
  const colors = gradientColors(stops, at as (number | undefined)[])
  // A radial gradient's last colour fills the box beyond its ending shape (the corners, for a closest-side circle).
  return value.kind === 'radial-gradient' ? [...colors, stops.at(-1)!] : colors
}

const colorKey = (color: Rgba) => `${Math.round(color.r)},${Math.round(color.g)},${Math.round(color.b)},${Math.round(color.a * 255)}`

/**
 * The colours `top` (one colour, or a gradient's) shows over each of `below`, deduped, or null when that is more than
 * `MAX_BACKGROUNDS`. The work is bounded before it is done: an opaque colour covers what is below it, a see-through
 * one is composited over each colour below, and when that comes to more than `MAX_BACKGROUNDS` composites the result
 * is unresolved without compositing any; while compositing, it stops at the cap.
 */
function paintOver(top: readonly Rgba[], below: readonly Rgba[]): Rgba[] | null {
  let work = 0
  for (const color of top) work += color.a >= 1 ? 1 : below.length
  if (work > MAX_BACKGROUNDS) return null
  const seen = new Map<string, Rgba>()
  for (const color of top) {
    for (const shown of color.a >= 1 ? [color] : color.a === 0 ? below : below.map(under => composite(color, under))) {
      seen.set(colorKey(shown), shown)
      if (seen.size > MAX_BACKGROUNDS) return null
    }
  }
  return [...seen.values()]
}

/**
 * An element with an opacity below 1 around a text: what is inside it is painted as one layer, then shown at `alpha`
 * over `below`, the colours behind that element (null: they can't be resolved).
 */
interface Fade {
  alpha: number
  below: readonly Rgba[] | null
}

/** What one element is in one mode: its text colour, the colours behind it, its font size and weight. */
interface InMode {
  /** Null: it can't be resolved. */
  color: Rgba | null
  /**
   * The colours that may be behind its text (one, or a gradient's), or null when they can't be resolved: opaque, or
   * inside a fade the layer's own, see-through where the layer shows what is below it.
   */
  background: readonly Rgba[] | null
  /** The fades around it, outermost first: none when nothing around it has an opacity below 1. */
  fades: readonly Fade[]
  /** Its own computed opacity, which an `opacity: inherit` below it takes (not what shows: that is `fades`); null when it can't be resolved. */
  opacity: number | null
  /** Whether a background image stands behind it, over `background` (its colour below the image). */
  image: boolean
  /** Null: a size that can't be turned into pixels. */
  size: number | null
  bold: boolean
  /** The text outline's width in pixels (0: none), or null when it can't be known. */
  strokeWidth: number | null
  /** The outline's colour: `current` follows the text colour; null when it can't be resolved. */
  stroke: Rgba | 'current' | null
  /** Under a mask, on it or around it, whose gradient turns fully transparent somewhere (or can't be resolved). */
  masked: boolean
}

/** What an element passes on to the text inside it, under one condition and set of states. */
interface Computed {
  modes: readonly InMode[]
  hidden: boolean
  invisible: boolean
  exempt: boolean
  /** A filter, backdrop filter or blend mode on it or around it: its colours can't be computed. */
  effects: boolean
}

interface Variant {
  /** For the cache: none, hover, or focus on one element (by its place in document order). */
  key: string
  state?: 'hover' | 'focus-visible' | AriaLikeState
  /** For focus: the focused element. Only it and what is inside it can differ from no focus. */
  target?: RenderedElement
  states: (element: RenderedElement) => readonly State[]
}

const NONE: Variant = { key: '', states: () => [] }
const HOVER: Variant = { key: 'hover', state: 'hover', states: () => ['hover'] }
/**
 * The states an element is in by what it says (a checked input, a widget's `aria-selected`, `aria-expanded`,
 * `aria-current`): each checked as every element at once, as hover is, so a label around a checked radio and the radio
 * both are, and a tab's text with the tab.
 */
type AriaLikeState = 'checked' | 'selected' | 'expanded' | 'current'
const ARIA_LIKE: readonly AriaLikeState[] = ['checked', 'selected', 'expanded', 'current']
const stateVariant = (state: AriaLikeState): Variant => ({ key: state, state, states: () => [state] })
const ARIA_LIKE_VARIANTS: Readonly<Record<AriaLikeState, Variant>> = { checked: stateVariant('checked'), selected: stateVariant('selected'), expanded: stateVariant('expanded'), current: stateVariant('current') }
const FOCUS: readonly State[] = ['focus', 'focus-visible']
const focusOn = (target: RenderedElement): Variant => ({ key: `focus:${target.order}`, state: 'focus-visible', target, states: other => other === target ? FOCUS : [] })

/** Disabled controls are exempt from contrast (WCAG: inactive user interface components). */
const DISABLES = new Set(['button', 'input', 'select', 'textarea', 'fieldset', 'optgroup', 'option'])

const sameColor = (a: Rgba | null, b: Rgba | null): boolean => a === b || (!!a && !!b && a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a)
const sameStroke = (a: Rgba | 'current' | null, b: Rgba | 'current' | null): boolean => a === 'current' || b === 'current' ? a === b : sameColor(a, b)
const sameColors = (a: readonly Rgba[] | null, b: readonly Rgba[] | null): boolean => a === b || (!!a && !!b && a.length === b.length && a.every((color, at) => sameColor(color, b[at]!)))
const sameFades = (a: readonly Fade[], b: readonly Fade[]): boolean => a === b || (a.length === b.length && a.every((fade, at) => fade.alpha === b[at]!.alpha && sameColors(fade.below, b[at]!.below)))

/** Whether two computed results are the same in everything a text inherits. */
const sameComputed = (a: Computed, b: Computed): boolean => a.hidden === b.hidden && a.invisible === b.invisible && a.exempt === b.exempt && a.effects === b.effects
  && a.modes.every((mode, at) => {
    const other = b.modes[at]!
    return sameColor(mode.color, other.color) && sameColors(mode.background, other.background) && sameFades(mode.fades, other.fades) && mode.image === other.image && mode.size === other.size && mode.bold === other.bold
      && mode.strokeWidth === other.strokeWidth && sameStroke(mode.stroke, other.stroke) && mode.masked === other.masked
  })

const TRANSPARENT: Rgba = { r: 0, g: 0, b: 0, a: 0 }
/** The properties that change how an element's colours show in ways the checker doesn't compute. */
const EFFECTS = ['filter', 'backdrop-filter', 'mix-blend-mode']

/**
 * An element's opacity in `mode`: 1 when none is set (it isn't inherited), `above`'s own for `inherit`; null when it can't
 * be resolved.
 */
function opacityIn(styles: StyleSheet, value: StyleValue | undefined, mode: Mode, above: number | null): number | null {
  if (!value || isKeyword(value, 'initial', 'unset')) return 1
  if (isKeyword(value, 'inherit')) return above
  const amount = resolved(styles, value, mode)
  return amount?.kind === 'number' ? Math.min(1, Math.max(0, amount.value)) : null
}

/**
 * The colour pairs a text shows: its colour and the background next to it, as they reach the screen through every fade
 * around it (each layer composited at its opacity over what is below it), deduped; null when they can't be resolved
 * or would be more than `MAX_BACKGROUNDS`, none when a fade hides the text completely.
 */
function shownPairs(style: InMode): { text: Rgba, background: Rgba }[] | null {
  const { background } = style
  const color = inkOf(style)
  if (!color || !background) return null
  let pairs = background.map(below => ({ text: color.a < 1 ? composite(color, below) : color, background: below }))
  for (let at = style.fades.length - 1; at >= 0; at--) {
    const { alpha, below } = style.fades[at]!
    if (!below) return null
    if (alpha === 0) return []
    const seen = new Map<string, { text: Rgba, background: Rgba }>()
    for (const pair of pairs) {
      for (const under of below) {
        const shown = { text: composite({ ...pair.text, a: pair.text.a * alpha }, under), background: composite({ ...pair.background, a: pair.background.a * alpha }, under) }
        seen.set(`${colorKey(shown.text)}|${colorKey(shown.background)}`, shown)
        if (seen.size > MAX_BACKGROUNDS) return null
      }
    }
    pairs = [...seen.values()]
  }
  return pairs
}

/**
 * The colour a text is read by: its own, or, when that is fully transparent and the text has an outline, the outline's
 * (null when either can't be resolved).
 */
function inkOf(style: InMode): Rgba | null {
  const { color, strokeWidth, stroke } = style
  if (!color || color.a > 0 || strokeWidth === 0) return color
  if (strokeWidth === null) return null
  return stroke === 'current' ? color : stroke
}

/** Below this width, an outline around a transparent fill is too thin to read. */
const THIN_OUTLINE = 2
const thinOutline = (style: InMode): boolean => style.color?.a === 0 && style.strokeWidth !== null && style.strokeWidth > 0 && style.strokeWidth < THIN_OUTLINE

/** An outline colour in `mode`: `currentcolor` (directly, through a variable, or as the initial value) is `current`. */
function strokeIn(styles: StyleSheet, value: StyleValue, mode: Mode): Rgba | 'current' | null {
  if (isKeyword(value, 'initial') || isCurrent(styles, value, mode)) return 'current'
  return resolveColor(styles, value, mode)
}

/**
 * Whether a mask in `mode` may hide what it covers: a gradient with a fully transparent stop (where the mask is
 * transparent, nothing shows), or one whose value or stops can't be resolved.
 */
function hidesSome(styles: StyleSheet, value: StyleValue, mode: Mode, ink: Rgba | null): boolean {
  const mask = resolved(styles, value, mode)
  if (mask?.kind !== 'gradient' && mask?.kind !== 'radial-gradient') return true
  return mask.stops.some(stop => (colorIn(styles, stop.color, mode, ink)?.a ?? 0) === 0)
}

/** The last document order inside a list of rendered nodes (every branch), or -1. */
function lastOrder(nodes: readonly RenderedNode[], ends: WeakMap<RenderedElement, number>): number {
  let last = -1
  for (const node of nodes) {
    const inside = node.kind === 'element'
      ? endOf(node, ends)
      : node.kind === 'if'
        ? Math.max(lastOrder(node.then, ends), lastOrder(node.else, ends))
        : node.kind === 'each' ? Math.max(lastOrder(node.items, ends), lastOrder(node.empty, ends)) : -1
    last = Math.max(last, node.order, inside)
  }
  return last
}

/** The last document order inside an element: what is inside it is the orders after its own, up to this one. */
function endOf(element: RenderedElement, ends: WeakMap<RenderedElement, number>): number {
  let end = ends.get(element)
  if (end === undefined) ends.set(element, end = Math.max(element.order, lastOrder(element.children, ends)))
  return end
}

/** What an element declares itself, by property. */
type Own = ReadonlyMap<string, StyleValue>

/** What shows behind a text in one mode: the colours behind it, the fades around it, and a background image over them. */
interface Backdrop {
  behind: readonly Rgba[] | null
  fades: readonly Fade[]
  covered: boolean
}

/** The text colour of an element in `mode`: inherited, black (`initial`), or its own. */
function inkIn(styles: StyleSheet, color: StyleValue | undefined, mode: Mode, above: Rgba | null): Rgba | null {
  if (!color || isKeyword(color, ...INHERITING)) return above
  if (isKeyword(color, 'initial')) return { r: 0, g: 0, b: 0, a: 1 }
  return colorIn(styles, color, mode, above)
}

/**
 * An opacity below 1 paints the element and what is inside it as one layer, starting see-through, which then shows
 * at that opacity over what is behind the element.
 */
function fadeIn(alpha: number | null, above: InMode): Backdrop {
  if (alpha === null) return { behind: null, fades: above.fades, covered: above.image }
  if (alpha < 1) return { behind: above.background && [TRANSPARENT], fades: [...above.fades, { alpha, below: above.background }], covered: above.image }
  return { behind: above.background, fades: above.fades, covered: above.image }
}

/** The background colour over what is behind: `currentcolor` is the text's own. */
function fillIn(styles: StyleSheet, background: StyleValue | undefined, mode: Mode, ink: Rgba | null, layer: Backdrop): Backdrop {
  if (!background || isKeyword(background, ...GLOBAL)) return layer
  const fill = colorIn(styles, background, mode, ink)
  return { ...layer, behind: fill && layer.behind ? paintOver([fill], layer.behind) : null, covered: fill && fill.a >= 1 ? false : layer.covered }
}

/** A gradient over what is behind: unresolved when a stop or what is behind is. */
function gradientIn(styles: StyleSheet, value: GradientValue | RadialGradientValue, mode: Mode, ink: Rgba | null, layer: Backdrop): Backdrop {
  const stops = value.stops.map(stop => colorIn(styles, stop.color, mode, ink))
  if (stops.some(stop => stop === null) || !layer.behind) return { ...layer, behind: null }
  const colors = stops as Rgba[]
  return { ...layer, behind: paintOver(gradientValueColors(value, colors), layer.behind), covered: colors.every(stop => stop.a >= 1) ? false : layer.covered }
}

/** The background image or gradient over what is behind. */
function imageIn(styles: StyleSheet, image: StyleValue | undefined, mode: Mode, ink: Rgba | null, layer: Backdrop): Backdrop {
  if (!image || isKeyword(image, 'none', ...GLOBAL)) return layer
  const value = resolved(styles, image, mode)
  if (value?.kind === 'gradient' || value?.kind === 'radial-gradient') return gradientIn(styles, value, mode, ink, layer)
  if (value?.kind === 'image') return { ...layer, covered: true }
  return { ...layer, behind: null }
}

/** The font size in pixels: its own, or the browser's for a heading, over the size around it; null when unknown. */
function sizeIn(styles: StyleSheet, size: StyleValue | undefined, tag: string, above: number | null, mode: Mode): number | null {
  if (above === null) return null
  if (size) return toPx(styles, size, above, mode)
  return Object.hasOwn(UA_SIZES, tag) ? above * UA_SIZES[tag]! : above
}

/** Whether the text is bold: its own weight (700 and up, `bold`, `bolder`), else the browser's for the tag, else inherited. */
function boldIn(styles: StyleSheet, weight: StyleValue | undefined, tag: string, above: boolean, mode: Mode): boolean {
  const value = weight ? resolved(styles, weight, mode) : null
  if (value && !isKeyword(value, 'inherit', 'unset')) return value.kind === 'number' ? value.value >= 700 : isKeyword(value, 'bolder', 'bold')
  return UA_BOLD.has(tag) || above
}

/** The text outline's width in pixels: inherited, none (`initial`), or its own against the element's size. */
function outlineIn(styles: StyleSheet, width: StyleValue | undefined, mode: Mode, above: number | null, size: number | null): number | null {
  if (!width || isKeyword(width, 'inherit', 'unset')) return above
  if (isKeyword(width, 'initial')) return 0
  return toPx(styles, width, size ?? ROOT_PX, mode)
}

/** Whether the element is under a mask that may hide it, on it or around it. */
function maskedIn(styles: StyleSheet, mask: StyleValue | undefined, mode: Mode, ink: Rgba | null, above: boolean): boolean {
  return above || (!!mask && !isKeyword(mask, 'none', ...GLOBAL) && hidesSome(styles, mask, mode, ink))
}

/** What an element is in one mode, from its own declarations and what the element around it is. */
function modeIn(styles: StyleSheet, mode: Mode, tag: string, above: InMode, own: Own): InMode {
  const ink = inkIn(styles, own.get('color'), mode, above.color)
  const opacity = opacityIn(styles, own.get('opacity'), mode, above.opacity)
  const { behind, fades, covered } = imageIn(styles, own.get('background-image'), mode, ink, fillIn(styles, own.get('background-color'), mode, ink, fadeIn(opacity, above)))
  const size = sizeIn(styles, own.get('font-size'), tag, above.size, mode)
  const strokeColor = own.get('text-stroke-color')
  return {
    color: ink,
    background: behind,
    fades,
    opacity,
    image: covered,
    size,
    bold: boldIn(styles, own.get('font-weight'), tag, above.bold, mode),
    strokeWidth: outlineIn(styles, own.get('text-stroke-width'), mode, above.strokeWidth, size),
    stroke: !strokeColor || isKeyword(strokeColor, 'inherit', 'unset') ? above.stroke : strokeIn(styles, strokeColor, mode),
    masked: maskedIn(styles, own.get('mask-image'), mode, ink, above.masked)
  }
}

/** Whether the element is invisible: its own visibility, else the one around it. */
function invisibleIn(visibility: StyleValue | undefined, above: boolean): boolean {
  if (!visibility || isKeyword(visibility, 'inherit', 'unset')) return above
  return isKeyword(visibility, 'hidden', 'collapse')
}

/** Whether a filter, backdrop filter or blend mode is set on the element. */
const hasEffects = (own: Own): boolean => EFFECTS.some((property) => {
  const value = own.get(property)
  return !!value && !isKeyword(value, 'none', 'normal', ...GLOBAL)
})

/** Whether the element is left out of contrast: an option, or a disabled control. */
const isExempt = (element: RenderedElement): boolean => element.tag === 'option' || (DISABLES.has(element.tag) && isSet(element, 'disabled'))

/**
 * The computed styles of the rendered page, inherited from the page down: each element is computed once per
 * condition and variant, from its own declarations and its parent's computed styles, so a text's colour, size and
 * background are read from its nearest element without walking every ancestor again.
 *
 * Keyboard focus on one element can't change anything outside it: under a focus variant, an element that is neither
 * the focused one nor inside it is as without focus, and so is everything inside the focused one when its focus
 * changes nothing it passes on. Only what can differ is computed again, so a deep tree of focusable elements costs
 * one computation per focused element, not one per element above it.
 */
class Inheritance {
  private readonly cache = new WeakMap<RenderedElement, Map<string, Computed>>()
  private readonly ends = new WeakMap<RenderedElement, number>()
  readonly root: Computed

  private readonly index: StyleIndex

  constructor(index: StyleIndex, colors: { text: ColorInput, background: ColorInput }) {
    this.index = index
    const { styles, modes } = index
    this.root = {
      modes: modes.map((mode) => {
        const base = resolveColor(styles, colors.background, mode)
        return {
          color: resolveColor(styles, colors.text, mode),
          background: base ? [base.a < 1 ? composite(base, WHITE) : base] : null,
          fades: [],
          opacity: 1,
          image: false,
          size: ROOT_PX,
          bold: false,
          strokeWidth: 0,
          stroke: 'current',
          masked: false
        }
      }),
      hidden: false,
      invisible: false,
      exempt: false,
      effects: false
    }
  }

  of(element: RenderedElement | null, condition: number, variant: Variant): Computed {
    if (!element) return this.root
    // A container query that can't hold here: the element is as at the base (so is everything around it).
    if (!this.index.holds(element, condition)) return this.of(element, 0, variant)
    if (this.outsideFocus(element, condition, variant)) return this.of(element, condition, NONE)
    const key = `${condition}|${variant.key}`
    const byKey = this.cacheOf(element)
    const known = byKey.get(key)
    if (known) return known
    const parent = this.of(element.parent, condition, variant)
    const computed = this.compute(element, parent, this.index.declarations(element, condition, variant.states(element)))
    // The same as without the variant: the base result itself, so what is inside it can tell it changed nothing.
    const base = variant === NONE ? null : this.of(element, condition, NONE)
    const result = base && sameComputed(base, computed) ? base : computed
    byKey.set(key, result)
    return result
  }

  /** Whether focus on the variant's element changes nothing for this one: outside it, or the focus changes nothing there. */
  private outsideFocus(element: RenderedElement, condition: number, variant: Variant): boolean {
    const target = variant.target
    if (!target || element === target) return false
    const outside = element.order <= target.order || element.order > endOf(target, this.ends)
    return outside || this.of(target, condition, variant) === this.of(target, condition, NONE)
  }

  /** The element's computed styles by condition and variant, made when first asked for. */
  private cacheOf(element: RenderedElement): Map<string, Computed> {
    let byKey = this.cache.get(element)
    if (!byKey) {
      byKey = new Map()
      this.cache.set(element, byKey)
    }
    return byKey
  }

  /** An element from its own declarations and what the element around it passes on. */
  private compute(element: RenderedElement, parent: Computed, own: Own): Computed {
    const { styles, modes } = this.index
    return {
      modes: modes.map((mode, at) => modeIn(styles, mode, element.tag, parent.modes[at]!, own)),
      hidden: parent.hidden || isKeyword(own.get('display'), 'none'),
      invisible: invisibleIn(own.get('visibility'), parent.invisible),
      exempt: parent.exempt || isExempt(element),
      effects: parent.effects || hasEffects(own)
    }
  }
}

/** Input types that show their value as text: buttons, and fields when they are filled in. */
const BUTTON_INPUTS = new Set(['submit', 'reset', 'button'])
const TEXT_INPUTS = new Set(['text', 'email', 'search', 'tel', 'url', 'number', 'password'])

/** What a text holder shows, for the message; null when nothing (blank), undefined when it can't be known. */
function shownBy(holder: RenderedText | RenderedElement, context: RuleContext): string | null | undefined {
  const language = context.languages[0]!
  if (holder.kind === 'text') {
    if (knownBlank(holder)) return null
    return textIn(holder.value, language) ?? undefined
  }
  const type = literal(holder, 'type') ?? 'text'
  const value = holder.attributes.get('value')
  if (!value) return BUTTON_INPUTS.has(type) && type !== 'button' ? (type === 'submit' ? 'Submit' : 'Reset') : null
  const text = textIn(value, language)
  return text === null ? undefined : text.trim() ? text : null
}

/** The inputs whose value shows as text: input buttons, and text fields with a value. */
function textInputs(context: RuleContext): RenderedElement[] {
  return context.page.elements.filter((element) => {
    if (element.synthetic || element.tag !== 'input') return false
    const type = literal(element, 'type') ?? 'text'
    return BUTTON_INPUTS.has(type) || (TEXT_INPUTS.has(type) && element.attributes.has('value'))
  })
}

interface Worst {
  ratio: number
  required: number
  condition: Condition
  variant: Variant
  large: boolean
  image: boolean
}

/** The contrast found for the texts of one element: the worst per mode, and whether some can't be computed. */
interface Verdict {
  worst: Map<Mode, Worst>
  image: boolean
  unresolved: boolean
  /** Under a filter, backdrop filter or blend mode. */
  effects: boolean
  /** Where its texts are first outlined too thinly to read (a transparent fill, an outline under 2px), if anywhere. */
  thin: { width: number, mode: Mode, condition: Condition, variant: Variant } | null
  /** Where its texts are first under a mask that may hide them, if anywhere. */
  masked: { mode: Mode, condition: Condition, variant: Variant } | null
}

/**
 * Whether a text is decoration whose words the page shows elsewhere: hidden from screen readers (`aria-hidden` on its
 * element or around it), and every word of it, in every language, in a text that isn't hidden and can show with it.
 */
function decorative(text: RenderedText, context: RuleContext, hiddenAround: (element: RenderedElement | null) => boolean): boolean {
  if (!hiddenAround(text.parent)) return false
  const elsewhere = context.page.texts.filter(other => other !== text && !hiddenAround(other.parent) && together(text, other))
  return context.languages.every((language) => {
    const own = wordsIn(text, language)
    if (!own?.size) return false
    const shown = new Set<string>()
    for (const other of elsewhere) for (const word of wordsIn(other, language) ?? []) shown.add(word)
    return [...own].every(word => shown.has(word))
  })
}

/** The words of a text in `language` (letters and digits, in lowercase), or null when it can't be known. */
function wordsIn(text: RenderedText, language: Language): Set<string> | null {
  const value = textIn(text.value, language)
  return value === null ? null : new Set(value.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
}

function checkContrast(context: RuleContext, index: StyleIndex, inheritance: Inheritance, focusable: (element: RenderedElement) => Variant | null): void {
  const { page } = context
  const { modes } = index
  // Whether an element or one around it has a hover rule, and the focus variants of the focusable elements around it.
  const hoverAround = new WeakMap<RenderedElement, boolean>()
  const hovered = (element: RenderedElement | null): boolean => {
    if (!element) return false
    let known = hoverAround.get(element)
    if (known === undefined) hoverAround.set(element, known = index.hovers(element, null) || hovered(element.parent))
    return known
  }
  const statesAround = new WeakMap<RenderedElement, readonly AriaLikeState[]>()
  /** The checked-like states a rule of the element, or of one around it, styles. */
  const stated = (element: RenderedElement | null): readonly AriaLikeState[] => {
    if (!element) return []
    let known = statesAround.get(element)
    if (known === undefined) {
      const around = stated(element.parent)
      statesAround.set(element, known = ARIA_LIKE.filter(state => around.includes(state) || index.checks(element, state)))
    }
    return known
  }
  const focusAround = new WeakMap<RenderedElement, readonly Variant[]>()
  const focuses = (element: RenderedElement | null): readonly Variant[] => {
    if (!element) return []
    let known = focusAround.get(element)
    if (!known) {
      const own = focusable(element)
      const outer = focuses(element.parent)
      known = own ? [own, ...outer] : outer
      focusAround.set(element, known)
    }
    return known
  }

  const verdicts = new Map<RenderedElement | null, Verdict | null>()
  const verdictOf = (element: RenderedElement | null): Verdict | null => {
    if (verdicts.has(element)) return verdicts.get(element)!
    let verdict: Verdict | null = null
    if (!inheritance.of(element, 0, NONE).exempt) {
      verdict = { worst: new Map(), image: false, unresolved: false, effects: false, thin: null, masked: null }
      const variants: Variant[] = [NONE, ...hovered(element) ? [HOVER] : [], ...stated(element).map(state => ARIA_LIKE_VARIANTS[state]), ...focuses(element)]
      index.conditions.forEach((condition, conditionAt) => {
        // A container query that can't hold here is the base, already read; at the page's top only the base is.
        if (conditionAt > 0 && (!element || !index.holds(element, conditionAt))) return
        // Under forced colours the browser sets the text's and background's colours.
        if (condition.forced) return
        const base = inheritance.of(element, conditionAt, NONE)
        for (const variant of variants) {
          const computed = inheritance.of(element, conditionAt, variant)
          // A variant that changes nothing here was read with the base.
          if ((variant !== NONE && computed === base) || computed.hidden || computed.invisible) continue
          if (!verdict!.masked) {
            const at = computed.modes.findIndex(style => style.masked)
            if (at >= 0) verdict!.masked = { mode: modes[at]!, condition, variant }
          }
          if (computed.effects) {
            verdict!.effects = true
            continue
          }
          modes.forEach((mode, modeAt) => readModeStyle(verdict!, computed.modes[modeAt]!, mode, condition, variant))
        }
      })
    }
    verdicts.set(element, verdict)
    return verdict
  }

  const hiddenFrom = new WeakMap<RenderedElement, boolean>()
  const hiddenAround = (element: RenderedElement | null): boolean => {
    if (!element) return false
    let known = hiddenFrom.get(element)
    if (known === undefined) hiddenFrom.set(element, known = isHidden(element) || hiddenAround(element.parent))
    return known
  }

  const holders: (RenderedText | RenderedElement)[] = [...page.texts, ...textInputs(context)].sort((a, b) => a.order - b.order)
  for (const holder of holders) {
    const shown = shownBy(holder, context)
    if (shown === null) continue
    const verdict = verdictOf(holder.kind === 'text' ? holder.parent : holder)
    if (!verdict) continue
    reportVerdict({ context, modes, holder, what: holderName(holder, shown), hiddenAround }, verdict)
  }
}

/**
 * Adds what a text's style in one mode, condition and variant shows to its verdict: the first outline too thin to
 * read, colours that can't be resolved, a background image, and the contrast when it is the worst found in that mode.
 */
function readModeStyle(verdict: Verdict, style: InMode, mode: Mode, condition: Condition, variant: Variant): void {
  if (!verdict.thin && thinOutline(style)) verdict.thin = { width: style.strokeWidth!, mode, condition, variant }
  const pairs = shownPairs(style)
  if (!pairs) {
    verdict.unresolved = true
    return
  }
  if (!pairs.length) return
  if (style.image) verdict.image = true
  const large = style.size !== null && isLargeText(style.size, style.bold)
  const required = large ? WCAG_MINIMUMS.AA.largeText : WCAG_MINIMUMS.AA.text
  let ratio = Infinity
  for (const pair of pairs) ratio = Math.min(ratio, contrastRatio(pair.text, pair.background))
  if (ratio >= required) return
  const known = verdict.worst.get(mode)
  if (!known || ratio / required < known.ratio / known.required) verdict.worst.set(mode, { ratio, required, condition, variant, large, image: style.image })
}

/** One text's or input's findings to report: the page's context, the sheet's modes, and how the holder is named. */
interface VerdictReport {
  context: RuleContext
  modes: readonly Mode[]
  holder: RenderedText | RenderedElement
  /** `The text "Read more"`, `The text of this <input type="search">`. */
  what: string
  hiddenAround: (element: RenderedElement | null) => boolean
}

/** How a finding names what it is about: the text it shows when known, and an input's type. */
function holderName(holder: RenderedText | RenderedElement, shown: string | undefined): string {
  if (holder.kind === 'element') return `The text${shown?.trim() ? ` ${quote(shown)}` : ''} of this <input type="${literal(holder, 'type') ?? 'text'}">`
  return shown?.trim() ? `The text ${quote(shown)}` : 'This text'
}

/** ` in dark mode`, where the styles have more than one mode. */
const modeWords = (modes: readonly Mode[], mode: Mode): string => modes.length > 1 ? ` in ${mode} mode` : ''

/** ` on hover`, ` when checked` or ` on keyboard focus`: the state a finding is made in, or nothing for none. */
function stateWords(variant: Variant): string {
  switch (variant.state) {
    case 'hover': return ' on hover'
    case 'checked': return ' when checked'
    case 'selected': return ' when selected'
    case 'expanded': return ' when open'
    case 'current': return ' when it is the page shown'
    case 'focus-visible': return ' on keyboard focus'
    default: return ''
  }
}

/** The breakpoint, container query and state a finding is made under, as the issue's details. */
function placeDetails(condition: Condition, variant: Variant): { breakpoint?: string, container?: string, state?: NonNullable<Variant['state']> } {
  return {
    ...(condition.breakpoint ? { breakpoint: condition.breakpoint } : {}),
    ...(condition.container ? { container: condition.container } : {}),
    ...(variant.state ? { state: variant.state } : {})
  }
}

/** Reports what the contrast check found for one holder, in a fixed order: contrast per mode, then what it can't tell. */
function reportVerdict(report: VerdictReport, verdict: Verdict): void {
  const { context: { reporter }, holder, what } = report
  for (const [mode, found] of verdict.worst) reportContrast(report, mode, found)
  if (verdict.unresolved) {
    reporter.add('contrast-unresolved', holder, `${what} has a colour or background the checker can't resolve in every mode (a variable that comes to no colour, an opacity that comes to no number, or too many see-through gradients over one another), so its contrast can't be computed: give it colours the styles resolve`)
  }
  if (verdict.effects) {
    reporter.add('contrast-unresolved', holder, `${what} is under a filter, backdrop filter or blend mode, which change how its colours show, so its contrast can't be computed: check it by hand in every mode`)
  }
  const thin = verdict.thin
  if (thin && (holder.kind === 'element' || !decorative(holder, report.context, report.hiddenAround))) reportThin(report, thin)
  const masked = verdict.masked
  if (masked && !report.hiddenAround(holder.kind === 'text' ? holder.parent : holder)) reportMasked(report, masked)
  if (verdict.image && !verdict.worst.size) {
    reporter.add('contrast-unknown', holder, `${what} stands on a background image: its colour below the image passes, but check the text over the image by hand in every mode, or give the text a background colour of its own`)
  }
}

function reportContrast({ context: { reporter }, modes, holder, what }: VerdictReport, mode: Mode, found: Worst): void {
  const ratio = Math.floor(found.ratio * 100) / 100
  const below = found.image ? ' (the colour below its background image, which shows while the image loads or when it doesn\'t)' : ''
  reporter.add('contrast', holder, `${what} has a contrast of ${ratio}:1 with its background${below}${modeWords(modes, mode)}${found.condition.where}${stateWords(found.variant)}, below the ${found.required}:1 ${found.large ? 'large text' : 'text'} needs: make the text or its background darker or lighter`, {
    mode,
    ratio,
    required: found.required,
    ...placeDetails(found.condition, found.variant)
  })
}

function reportThin({ context: { reporter }, modes, holder, what }: VerdictReport, thin: NonNullable<Verdict['thin']>): void {
  reporter.add('text-outline-thin', holder, `${what} has a transparent fill and an outline of ${thin.width}px${modeWords(modes, thin.mode)}${thin.condition.where}${stateWords(thin.variant)}, too thin to read: give it an outline of at least ${THIN_OUTLINE}px or a fill, or, when it is decoration, hide it from screen readers (aria-hidden) and show its words in a text elsewhere on the page`, {
    mode: thin.mode,
    ...placeDetails(thin.condition, thin.variant)
  })
}

function reportMasked({ context: { reporter }, modes, holder, what }: VerdictReport, masked: NonNullable<Verdict['masked']>): void {
  reporter.add('text-masked', holder, `${what} is under a mask whose gradient turns transparent${modeWords(modes, masked.mode)}${masked.condition.where}${stateWords(masked.variant)}, which may hide it: check by hand that it shows, or, when it is decoration, hide it from screen readers (aria-hidden)`, {
    mode: masked.mode,
    ...placeDetails(masked.condition, masked.variant)
  })
}

/** Whether two colours look different: a channel changes by at least `MIN_CHANGE` of 255, or the opacity by a tenth. */
const MIN_CHANGE = 16
const differ = (a: Rgba | null, b: Rgba | null): boolean => !!a && !!b && (Math.abs(a.r - b.r) >= MIN_CHANGE || Math.abs(a.g - b.g) >= MIN_CHANGE || Math.abs(a.b - b.b) >= MIN_CHANGE || Math.abs(a.a - b.a) >= 0.1)

/** A value written the same way whatever the order of its keys (a keyword as its word), to compare declarations. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (record.kind === 'keyword' && typeof record.value === 'string') return `keyword:${record.value}`
    return `{${Object.keys(record).filter(key => record[key] !== undefined).sort().map(key => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value ?? null)
}

/** What a property is when no style sets it, for the properties a focus style may set to it and show nothing. */
const DEFAULTS: Readonly<Record<string, string>> = {
  'text-decoration-style': 'keyword:solid',
  'text-decoration-thickness': 'keyword:auto'
}

/** A declared value, normalised: unset, `initial` and `unset` are the property's default where it has one. */
function declared(declarations: ReadonlyMap<string, StyleValue>, property: string): string {
  const value = declarations.get(property)
  const fallback = Object.hasOwn(DEFAULTS, property) ? DEFAULTS[property]! : null
  if (fallback !== null && (!value || isKeyword(value, 'initial', 'unset'))) return fallback
  return canonical(value)
}

/** Whether each colour of `a` is near one of `b`, and each of `b` near one of `a`: the same background to the eye. */
function sameBackground(a: readonly Rgba[], b: readonly Rgba[]): boolean {
  const near = (color: Rgba, list: readonly Rgba[]) => list.some(other => !differ(color, other))
  return a.every(color => near(color, b)) && b.every(color => near(color, a))
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const

/** A width in pixels in `mode`: keywords are 1 to 5px, an unknown length (a viewport unit) counts as more than 0. */
function widthOf(styles: StyleSheet, value: StyleValue | undefined, mode: Mode, fallback: number): number {
  if (!value || isKeyword(value, ...GLOBAL)) return fallback
  const at = resolved(styles, value, mode)
  if (!at) return 0
  if (at.kind === 'keyword') return at.value === 'thin' ? 1 : at.value === 'thick' ? 5 : 3
  if (at.kind === 'length') return at.value === 0 ? 0 : at.value
  return 1
}

/**
 * An element without and with keyboard focus, in one mode under one condition: its winning declarations, and its
 * computed text colour and background (which inherit and composite).
 */
interface FocusLook {
  base: ReadonlyMap<string, StyleValue>
  focused: ReadonlyMap<string, StyleValue>
  /** Computed when something needs them (they inherit and composite, so they cost more than the declarations). */
  colors: () => { base: InMode, focused: InMode }
}

/** The declarations that can change an element's computed text colour or background. */
const COLORING = ['color', 'background-color', 'background-image']

/**
 * Whether the focus outline shows, in `mode`: a style other than none, a width above 0, a colour that isn't transparent.
 * Under forced colours (`forced`) the browser draws a transparent outline in a system colour, so only style and width count.
 */
function outlineShows(styles: StyleSheet, declarations: ReadonlyMap<string, StyleValue>, mode: Mode, ink: () => Rgba | null, forced = false): boolean {
  const style = declarations.get('outline-style')
  if (isKeyword(style, 'none')) return false
  if (widthOf(styles, declarations.get('outline-width'), mode, 3) === 0) return false
  const color = declarations.get('outline-color')
  if (color && !forced && !isKeyword(color, ...GLOBAL)) {
    const resolvedColor = colorIn(styles, color, mode, isCurrent(styles, color, mode) ? ink() : null)
    if (!resolvedColor || resolvedColor.a === 0) return false
  }
  return true
}

/**
 * Whether an element's focus styles change something that shows, compared with the element without focus.
 * `outline: false` leaves the outline out (for what replaces a removed one).
 */
function focusShows(styles: StyleSheet, element: RenderedElement, look: FocusLook, mode: Mode, options: { outline: boolean }): boolean {
  const ink = () => look.colors().focused.color
  const differs = (property: string) => declared(look.base, property) !== declared(look.focused, property)
  const changed = (property: string) => differs(property) && !isKeyword(look.focused.get(property), ...GLOBAL)
  const focus: FocusChange = { styles, look, mode, ink, differs, changed }
  return colorShows(focus)
    || (options.outline && ['outline-style', 'outline-width', 'outline-color'].some(changed) && outlineShows(styles, look.focused, mode, ink))
    || shadowShows(focus)
    || SIDES.some(side => borderShows(focus, side))
    || underlineShows(focus, element)
}

/**
 * One element's focus look in one mode, with what the parts of `focusShows` ask of it: the focused text colour
 * (`ink`), whether a property is declared otherwise on focus (`differs`), and whether to something other than a
 * global keyword (`changed`).
 */
interface FocusChange {
  styles: StyleSheet
  look: FocusLook
  mode: Mode
  ink: () => Rgba | null
  differs: (property: string) => boolean
  changed: (property: string) => boolean
}

/**
 * What inherits and composites: the text colour and the background behind it (a gradient counts only for the
 * colours it shows over what was behind). They can differ only where a colour or background is declared otherwise.
 */
function colorShows({ styles, look, mode, differs }: FocusChange): boolean {
  if (!COLORING.some(differs)) return false
  const colors = look.colors()
  if (differ(colors.base.color, colors.focused.color)) return true
  const before = colors.base.background
  const after = colors.focused.background
  if (before && after && !sameBackground(before, after)) return true
  const image = look.focused.get('background-image')
  return differs('background-image') && !!image && resolved(styles, image, mode)?.kind === 'image'
}

/** A shadow that comes or changes, with a layer that has a colour and an extent. */
function shadowShows({ styles, look, mode, ink, changed }: FocusChange): boolean {
  if (!changed('box-shadow')) return false
  const value = look.focused.get('box-shadow')
  const shadow = value ? resolved(styles, value, mode) : null
  return shadow?.kind === 'shadow' && shadow.layers.some((layer) => {
    const color = colorIn(styles, layer.color, mode, isCurrent(styles, layer.color, mode) ? ink() : null)
    const extent = [layer.x, layer.y, layer.blur, layer.spread].some(length => length !== undefined && length.value !== 0)
    return !!color && color.a > 0 && extent
  })
}

/** A border on `side` that comes or changes, with a style, a width and a colour that show. */
function borderShows({ styles, look, mode, ink, changed }: FocusChange, side: typeof SIDES[number]): boolean {
  if (![`border-${side}-style`, `border-${side}-width`, `border-${side}-color`].some(changed)) return false
  const style = look.focused.get(`border-${side}-style`)
  if (!style || isKeyword(style, 'none', ...GLOBAL)) return false
  if (widthOf(styles, look.focused.get(`border-${side}-width`), mode, 3) === 0) return false
  const colorValue = look.focused.get(`border-${side}-color`)
  const color = colorValue && !isKeyword(colorValue, ...GLOBAL) ? colorIn(styles, colorValue, mode, isCurrent(styles, colorValue, mode) ? ink() : null) : ink()
  return !!color && color.a > 0
}

/** An underline that comes or goes (a link has one unless its styles take it away), or one that changes. */
function underlineShows({ styles, look, mode, changed }: FocusChange, element: RenderedElement): boolean {
  const { base, focused } = look
  const line = (declarations: ReadonlyMap<string, StyleValue>) => {
    const value = declarations.get('text-decoration-line')
    return value && !isKeyword(value, ...GLOBAL) ? canonical(value) : element.tag === 'a' ? 'keyword:underline' : 'keyword:none'
  }
  if (line(base) !== line(focused)) return true
  if (line(focused) === 'keyword:none') return false
  if (['text-decoration-style', 'text-decoration-thickness'].some(changed)) return true
  if (!changed('text-decoration-color')) return false
  const value = focused.get('text-decoration-color')!
  const prior = base.get('text-decoration-color')
  const colors = look.colors()
  const now = colorIn(styles, value, mode, colors.focused.color)
  const was = prior && !isKeyword(prior, ...GLOBAL) ? colorIn(styles, prior, mode, colors.base.color) : colors.base.color
  return differ(now, was)
}

/** Whether the outline is taken away in `mode`: `outline-style: none`, a width of 0 or a transparent colour (not under forced colours). */
const outlineRemoved = (styles: StyleSheet, declarations: ReadonlyMap<string, StyleValue>, mode: Mode, ink: () => Rgba | null, forced: boolean): boolean =>
  ['outline-style', 'outline-width', 'outline-color'].some(property => declarations.has(property)) && !outlineShows(styles, declarations, mode, ink, forced)

/** The most elements inside one focusable element whose hover styles are read for it. */
const MAX_HOVER_INSIDE = 8

function checkFocus(context: RuleContext, index: StyleIndex, inheritance: Inheritance): void {
  const hoverInside = hoversInside(context.page.elements, index)
  for (const element of context.page.elements) {
    if (!isFocusable(element)) continue
    const inside = hoverInside.get(element) ?? []
    if (!index.rulesOf(element).length && !inside.length) continue
    const focus: FocusCheck = { context, index, element, what: focusName(element), look: focusLook(index, inheritance, element) }
    checkMissingFocus(focus, inside)
    checkRemovedOutline(focus)
  }
}

/**
 * Elements with a hover style inside a focusable one (a card link whose title changes colour), by that focusable
 * one: it must show focus, as the styles can't style its child on its focus.
 */
function hoversInside(elements: readonly RenderedElement[], index: StyleIndex): Map<RenderedElement, RenderedElement[]> {
  const hoverInside = new Map<RenderedElement, RenderedElement[]>()
  for (const element of elements) {
    if (element.synthetic || isFocusable(element) || !index.hovers(element, null)) continue
    const control = ancestors(element).find(isFocusable)
    if (!control) continue
    const list = hoverInside.get(control) ?? []
    if (list.length < MAX_HOVER_INSIDE) list.push(element)
    hoverInside.set(control, list)
  }
  return hoverInside
}

/** One focusable element being checked: `what` names it in messages, `look` gives its focus look per condition and mode. */
interface FocusCheck {
  context: RuleContext
  index: StyleIndex
  element: RenderedElement
  what: string
  look: (condition: number, modeAt: number) => FocusLook
}

/** How messages name a focusable element: `<input type="…">` or its tag. */
const focusName = (element: RenderedElement): string => element.tag === 'input' ? `<input type="${literal(element, 'type') ?? 'text'}">` : show(element.tag)

/** An element's focus look under one condition in one mode; its colours are computed once, when first asked for. */
function focusLook(index: StyleIndex, inheritance: Inheritance, element: RenderedElement): (condition: number, modeAt: number) => FocusLook {
  const focus = focusOn(element)
  return (condition, modeAt) => {
    let colors: { base: InMode, focused: InMode } | undefined
    return {
      base: index.declarations(element, condition, []),
      focused: index.declarations(element, condition, FOCUS),
      colors: () => colors ??= { base: inheritance.of(element, condition, NONE).modes[modeAt]!, focused: inheritance.of(element, condition, focus).modes[modeAt]! }
    }
  }
}

/** Where a focus issue holds, as its details: the breakpoint, or else the container query, if any. */
const focusPlace = (condition: Condition): { breakpoint: string } | { container: string } | Record<string, never> =>
  condition.breakpoint ? { breakpoint: condition.breakpoint } : condition.container ? { container: condition.container } : {}

/** A hover style (its own, or of something `inside`) needs a focus style that shows, wherever the hover style holds. */
function checkMissingFocus({ context, index, element, what, look }: FocusCheck, inside: readonly RenderedElement[]): void {
  const missing = index.find(element, (condition, modeAt, mode) =>
    (index.hovers(element, condition) || inside.some(child => index.hovers(child, condition)))
    && !focusShows(index.styles, element, look(condition, modeAt), mode, { outline: true }))
  if (!missing) return
  const { condition, mode } = missing
  const where = `${modeWords(index.modes, mode)}${condition.where}`
  const message = index.hovers(element, null)
    ? `This ${what} changes on hover but shows nothing on keyboard focus${where}: give its class a focus-visible style that shows (an outline, a shadow, or a colour that differs) so keyboard users see where they are`
    : `Something inside this ${what} changes on hover, but the ${what} shows nothing on keyboard focus${where}: give the ${what}'s class a focus-visible style that shows (an outline, a shadow, or a colour that differs)`
  context.reporter.add('focus-style', element, message, { mode, ...focusPlace(condition) })
}

/**
 * A navigation folds at a breakpoint the styles have, or `none`: one whose breakpoint is gone would never fold, its
 * whole menu open on a phone. The website plugin refuses that on a save; this shows it beside the page.
 */
function checkFolds({ page, reporter }: RuleContext, styles: StyleSheet): void {
  const breakpoints = new Set(styles.breakpoints.map(breakpoint => breakpoint.id))
  for (const element of page.elements) {
    if (element.foldAt === undefined || element.foldAt === NO_FOLD || breakpoints.has(element.foldAt)) continue
    reporter.add('navigation-fold', element, `The navigation folds at the breakpoint ${element.foldAt}, which the site's styles don't have, so it never folds: pick one of the breakpoints, or set it never to fold`)
  }
}

/** No style takes the focus outline away without something else showing focus. */
function checkRemovedOutline({ context, index, element, what, look }: FocusCheck): void {
  const removed = index.find(element, (condition, modeAt, mode) => {
    const current = look(condition, modeAt)
    return outlineRemoved(index.styles, current.focused, mode, () => current.colors().focused.color, index.conditions[condition]!.forced === true) && !focusShows(index.styles, element, current, mode, { outline: false })
  })
  if (!removed) return
  const { condition, mode } = removed
  context.reporter.add('focus-removed', element, `The styles take away this ${what}'s focus outline${modeWords(index.modes, mode)}${condition.where} (outline none, 0 or transparent) and show nothing else on focus: keep the outline, or give it a focus-visible style that shows focus another way`, { mode, ...focusPlace(condition) })
}

export function checkStyles(context: RuleContext, styles: StyleSheet, colors: { text?: ColorInput | undefined, background?: ColorInput | undefined } | undefined): void {
  checkFolds(context, styles)
  const index = new StyleIndex(styles)
  const inheritance = new Inheritance(index, pageColors(styles, colors))
  // Keyboard focus on one focusable element whose styles change on focus: its own variant.
  const variants = new WeakMap<RenderedElement, Variant | null>()
  const focusable = (element: RenderedElement): Variant | null => {
    let variant = variants.get(element)
    if (variant === undefined) {
      const changes = isFocusable(element) && index.rulesOf(element).some(({ rule }) => rule.state === 'focus' || rule.state === 'focus-visible')
      variants.set(element, variant = changes ? focusOn(element) : null)
    }
    return variant
  }
  checkContrast(context, index, inheritance, focusable)
  checkFocus(context, index, inheritance)
}
