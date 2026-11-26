import { cascadeOrder, type PlacedRule } from './cascade.ts'
import { DEFAULT_FLUID_RANGE, MODES, PSEUDO_ELEMENTS, STATE_SELECTORS, type MediaCondition, type Mode, type StyleSheet, type Variable, type VariableCollection } from './model.ts'
import { isReserved, RESERVED_CLASS_PREFIXES, RESERVED_VARIABLE_PREFIXES } from './names.ts'
import { cssName, PROPERTY_ORDER, propertyOfCss } from './properties.ts'
import {
  breakpointQuery, classSelector, colorPropertyCss, containerName, containerQuery, localSelector, MEDIA_QUERIES, MODE_ATTRIBUTE, ruleSelector, supportsCondition, valueCss,
  type ResolveMedia, type ValueContext
} from './serialize.ts'
import { validateStyles, type StyleIssue } from './validate.ts'
import type { StyleValue } from './values.ts'
import { resolveValue, variableValue } from './variables.ts'
import { ISLAND_STATE_ATTRIBUTE, ISLAND_VALUE_PREFIX, POINTER_PROPERTIES } from './write.ts'

/*
 * The compiler: a site's styles in, one ordered, minified CSS file out, written once at publish (decision 0015).
 * The same styles always give the same bytes, whatever order an object's keys came in, so the output can be compared
 * in snapshot tests and cached by its hash.
 *
 * The file, in order:
 * 0. every colour variable registered as a `<color>` (`colorPropertiesCss`), so a transition on it fades it;
 * 1. the variables as custom properties: each collection's default mode on `:root`, then the other modes under
 *    `prefers-color-scheme` (when no mode is picked) and under `[data-shade-mode=…]` (when one is, on `<html>` or on
 *    any element: each mode's block holds every value that differs between modes, the default mode's too, and every
 *    variable referring to one of those, so a light section inside a dark page is light, aliases included);
 * 2. every rule in cascade order (`cascade.ts`), consecutive rules under the same media or container query or feature
 *    test sharing one block.
 */

export interface CompileOptions {
  /** A media library image's address, for background images. An image it can't resolve is left out with a warning. */
  resolveMedia?: ResolveMedia
  /**
   * The ids of variable collections a frontend writes itself (the theme's, which `themeToCss` writes from the current
   * theme): their variables are checked and referred to as any others, but not written, so they are in a page once.
   */
  omitCollections?: readonly string[]
  /**
   * The visitor's settings to write as holding: their rules without their `@media`, in their place in the cascade. For
   * the editor's canvas, which can't switch forced colours or reduced motion on; a page's CSS never sets it.
   */
  holding?: readonly MediaCondition[]
}

/** Something left out of the CSS that the styles asked for. */
export interface CompileWarning {
  path: string
  message: string
  /** The message's translation key (decision 0004 point 19), for the admin; absent for a message with a value in it. */
  key?: string
}

export type CompileResult
  = | { ok: true, css: string, warnings: CompileWarning[] }
    | { ok: false, issues: StyleIssue[] }

/**
 * Compiles untrusted styles: validates them first (`validateStyles`) and writes nothing when they fail. It writes from
 * the validator's plain copy only, never the caller's object. The result passes `cssProblem` as a last check, so a bug
 * in the writer can't publish a stylesheet that breaks out of its rules.
 */
export function compileStyles(input: unknown, options: CompileOptions = {}): CompileResult {
  const result = validateStyles(input)
  if (!result.ok) return result
  const warnings: CompileWarning[] = []
  const css = colorPropertiesCss(result.styles, options.omitCollections) + variablesCss(result.styles, options.omitCollections) + rulesCss(result.styles, options, warnings)
  const problem = cssProblem(css)
  if (problem) throw new Error(`The compiled CSS failed its last check: ${problem}`)
  return { ok: true, css, warnings }
}

const block = (selector: string, declarations: readonly string[]) => declarations.length ? `${selector}{${declarations.join(';')}}` : ''

/**
 * Every colour variable of the collections written (all but `omitCollections`) as a registered `<color>`
 * (`colorPropertyCss`), starting at its default mode's colour, an alias followed to it. One that comes to no colour
 * (it can't, once validated) is left unregistered.
 */
export function colorPropertiesCss(styles: StyleSheet, omitCollections: readonly string[] = []): string {
  let css = ''
  for (const collection of styles.variables) {
    if (omitCollections.includes(collection.id)) continue
    for (const variable of collection.variables) {
      if (variable.type !== 'color') continue
      const value = resolveValue(styles, { kind: 'var', name: variable.name }, collection.modes[0]!).value
      if (value?.kind === 'color') css += colorPropertyCss(variable.name, value.hex)
    }
  }
  return css
}

/**
 * The variables as custom properties, per mode. `:root` holds every default, and `prefers-color-scheme` the values a
 * mode has of its own (on `:root`, where the defaults are). `[data-shade-mode=…]` may be on any element, inside
 * another mode's, so it holds the mode's value (its own, else its collection's default) of every variable whose value
 * differs between its collection's modes, and of every variable that refers to one of those, directly or through
 * others (`modeBlockVariables`): a custom property holding `var()` is resolved on the element that declares it, so an
 * alias declared only on `:root` would keep the root's mode inside a section of another.
 */
export function variablesCss(styles: StyleSheet, omitCollections: readonly string[] = []): string {
  const written = (collection: VariableCollection) => !omitCollections.includes(collection.id)
  const defaults: string[] = []
  const scheme = new Map<Mode, string[]>(MODES.map(mode => [mode, []]))
  const context = valueContext(styles, {})
  const declaration = (variable: Variable, value: StyleValue) => `--${variable.name}:${valueCss(value, '', context)}`
  for (const collection of styles.variables.filter(written)) {
    const [defaultMode, ...others] = collection.modes
    for (const variable of collection.variables) {
      defaults.push(declaration(variable, variable.values[defaultMode!]!))
      for (const mode of others) {
        const value = variable.values[mode]
        if (value) scheme.get(mode)!.push(declaration(variable, value))
      }
    }
  }
  let css = block(':root', defaults)
  for (const [mode, declarations] of scheme) {
    if (declarations.length) css += `@media (prefers-color-scheme:${mode}){${block(`:root:not([${MODE_ATTRIBUTE}])`, declarations)}}`
  }
  const picked = modeBlockVariables(styles, declaration)
  for (const mode of MODES) {
    const declarations: string[] = []
    for (const collection of styles.variables.filter(written)) {
      for (const variable of collection.variables) {
        if (picked.get(mode)!.has(variable.name)) declarations.push(declaration(variable, variableValue({ variable, collection }, mode)))
      }
    }
    css += block(`[${MODE_ATTRIBUTE}=${mode}]`, declarations)
  }
  return css
}

/**
 * The names of the variables each `[data-shade-mode=…]` block declares: those written differently in their
 * collection's modes (in the blocks of those modes), then, until nothing changes, every variable whose value in the
 * mode refers to one already in that mode's block (a `var()`, a shadow's or gradient's colour).
 */
function modeBlockVariables(styles: StyleSheet, declaration: (variable: Variable, value: StyleValue) => string): Map<Mode, Set<string>> {
  const picked = new Map<Mode, Set<string>>(MODES.map(mode => [mode, new Set()]))
  for (const collection of styles.variables) {
    for (const variable of collection.variables) {
      const written = collection.modes.map(mode => declaration(variable, variableValue({ variable, collection }, mode)))
      if (new Set(written).size > 1) collection.modes.forEach(mode => picked.get(mode)!.add(variable.name))
    }
  }
  for (const mode of MODES) {
    const names = picked.get(mode)!
    if (!names.size) continue
    let grew = true
    while (grew) {
      grew = false
      for (const collection of styles.variables) {
        for (const variable of collection.variables) {
          if (names.has(variable.name)) continue
          if (referencedVariables(variableValue({ variable, collection }, mode)).some(name => names.has(name))) {
            names.add(variable.name)
            grew = true
          }
        }
      }
    }
  }
  return picked
}

/** The variables a value names: a `var()`, or the colours of a shadow's layers or a gradient's stops, or a list's items. */
function referencedVariables(value: StyleValue): string[] {
  switch (value.kind) {
    case 'var': return [value.name]
    case 'list': return value.items.flatMap(referencedVariables)
    case 'shadow': return value.layers.flatMap(layer => layer.color.kind === 'var' ? [layer.color.name] : [])
    case 'gradient':
    case 'radial-gradient': return value.stops.flatMap(stop => stop.color.kind === 'var' ? [stop.color.name] : [])
    default: return []
  }
}

function valueContext(styles: StyleSheet, options: CompileOptions): ValueContext {
  return { fluid: styles.fluid ?? DEFAULT_FLUID_RANGE, resolveMedia: options.resolveMedia }
}

/** The at-rule a rule stands under, or '' for none (a setting in `holding` included). */
function conditionOf(styles: StyleSheet, placed: PlacedRule, options: CompileOptions, context: ValueContext): string {
  const { breakpoint, container, media, supports } = placed.rule
  if (breakpoint !== undefined) return breakpointQuery(styles.breakpoints.find(item => item.id === breakpoint)!, styles.base)
  if (container !== undefined) return containerQuery(styles.containers!.find(item => item.id === container)!)
  if (media !== undefined) return options.holding?.includes(media) ? '' : MEDIA_QUERIES[media]
  if (supports !== undefined) return `@supports ${supportsCondition(supports, context)}`
  return ''
}

function rulesCss(styles: StyleSheet, options: CompileOptions, warnings: CompileWarning[]): string {
  const context = valueContext(styles, options)
  const containers = new Map(styles.classes.filter(style => style.container).map(style => [style.id, style.container!]))
  const placed = cascadeOrder(styles)
  // A container class without a base rule still needs one for its container declaration.
  for (const [id] of containers) {
    const style = styles.classes.find(item => item.id === id)!
    if (!style.rules.some(rule => !rule.breakpoint && !rule.container && !rule.media && !rule.supports && !rule.island && !rule.state && !rule.pseudo)) {
      const index = styles.classes.indexOf(style)
      placed.push({ source: { kind: 'class', id }, rule: { declarations: {} }, rank: [0, 0, index, 0] })
    }
  }
  placed.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2] || a.rank[3] - b.rank[3])

  let css = ''
  let open = ''
  for (const item of placed) {
    const { source, rule } = item
    const declarations: string[] = []
    const isBase = !rule.breakpoint && !rule.container && !rule.media && !rule.supports && !rule.island && !rule.state && !rule.pseudo
    if (source.kind === 'class' && isBase && containers.has(source.id)) declarations.push(`container:${containerName(source.id)}/${containers.get(source.id)}`)
    const properties = Object.keys(rule.declarations).sort((a, b) => PROPERTY_ORDER.get(a)! - PROPERTY_ORDER.get(b)!)
    for (const property of properties) {
      const value = valueCss(rule.declarations[property]!, property, context)
      if (value === null) {
        warnings.push({ path: `${source.kind === 'class' ? `class ${source.id}` : `node ${source.treeId}:${source.nodeId}`} ${property}`, message: 'An image that is no longer in the media library was left out', key: 'styles.errors.imageLeftOut' })
        continue
      }
      declarations.push(`${cssName(property)}:${value}`)
    }
    const selector = ruleSelector(source.kind === 'class' ? classSelector(source.id) : localSelector(source.treeId, source.nodeId), rule.state, rule.pseudo, rule.island)
    const written = block(selector, declarations)
    if (!written) continue
    const condition = conditionOf(styles, item, options, context)
    if (condition !== open) {
      if (open) css += '}'
      if (condition) css += `${condition}{`
      open = condition
    }
    css += written
  }
  if (open) css += '}'
  return css
}

/*
 * The grammar of what the compiler writes, for the last check. Block heads: the variables' (`:root`, the
 * `prefers-color-scheme` one, a mode's), a rule's (an island's state in `:where()` before it, a class or a node's local styles, a state's `STATE_SELECTORS` in `:where()`, a
 * pseudo-element), and the `@media` and `@container` queries and `@supports` tests rules stand under, one level deep. Declarations: custom
 * properties on the variables' heads; on a rule's, a property from the allow-list (by the name it is written with, its
 * `css` where it has one) or a container class's `container`.
 * A class is its id as it is, with a leading digit escaped (`\32 col`, `-\31 x`), or, for the id `-`, `\2d `. No class
 * is under SHADE's reserved class prefixes and no custom property under its variable prefixes (decision 0015).
 */
const IDENT_CHARS = '[A-Za-z0-9_-]'
const CLASS_HEAD = String.raw`\.(?:-?\\3[0-9] ${IDENT_CHARS}*|\\2d |-[A-Za-z_-]${IDENT_CHARS}*|[A-Za-z_]${IDENT_CHARS}*)`
const LOCAL_HEAD = String.raw`\[data-s="[0-9a-z]{1,7}:${IDENT_CHARS}{1,64}"\]`
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const STATE_HEAD = Object.values(STATE_SELECTORS).map(escaped).join('|')
const ISLAND_HEAD = String.raw`:where\(\[${ISLAND_STATE_ATTRIBUTE}~="[a-z][A-Za-z0-9]{0,63}:[a-z][a-z0-9-]{0,31}"\]\) `
const RULE_HEAD = new RegExp(String.raw`^(?:${ISLAND_HEAD})?(?:${CLASS_HEAD}|${LOCAL_HEAD})(?::where\((?:${STATE_HEAD})\))?(?:::(?:${PSEUDO_ELEMENTS.join('|')}))?$`)
const VARIABLE_HEADS: ReadonlySet<string> = new Set([':root', `:root:not([${MODE_ATTRIBUTE}])`, ...MODES.map(mode => `[${MODE_ATTRIBUTE}=${mode}]`)])
const WIDTH = String.raw`\((?:min|max)-width:\d{1,5}px\)`
const AT_HEAD = new RegExp(String.raw`^(?:@media (?:${WIDTH}|\(prefers-color-scheme:(?:${MODES.join('|')})\)|\(forced-colors:active\)|\(prefers-reduced-motion:reduce\))|@container c-${IDENT_CHARS}{1,64} ${WIDTH}(?: and ${WIDTH})?)$`)
/**
 * A feature test's head: one allow-listed property (checked by name) and a value with no brace, semicolon or at-sign,
 * whose parentheses stay inside the test's own (`nested`), so no second test is joined on with `or` or `and`.
 */
const SUPPORTS_HEAD = /^@supports (?:not )?\((-?[a-z]+(?:-[a-z]+)*):([^{};@]+)\)$/

/** Whether every parenthesis in `value` closes one opened before it in `value`, and all are closed. */
function nested(value: string): boolean {
  let depth = 0
  for (const char of value) {
    if (char === '(') depth++
    else if (char === ')' && --depth < 0) return false
  }
  return depth === 0
}
const CUSTOM_PROPERTY = /^--[a-z][a-z0-9-]{0,63}$/
/** A colour variable's registration, exactly as `colorPropertyCss` writes it. */
const COLOR_PROPERTY = /^@property (--[a-z][a-z0-9-]{0,63})\{syntax:"\\3c color\\3e ";inherits:true;initial-value:#[0-9a-f]{3,8}\}/
/**
 * A `var()` reading a custom property under SHADE's variable prefixes, in any case (declaring one is `grammarProblem`'s),
 * but for the pointer's place as a radial gradient's centre that follows it reads it (with its rest, in percent) and
 * an island's number as a number from an island reads it (with its rest, a plain number).
 */
const RESERVED_REFERENCE = new RegExp(String.raw`var\(--(?!(?:${POINTER_PROPERTIES.x}|${POINTER_PROPERTIES.y}),\d{1,3}(?:\.\d+)?%\)|${ISLAND_VALUE_PREFIX}[a-z][A-Za-z0-9]{0,63},-?(?:\d{1,6}(?:\.\d+)?|\.\d+)\))(?:${RESERVED_VARIABLE_PREFIXES.join('|')})`, 'i')
/** A quoted safe address, as `valueCss` writes one (`isSafeImageUrl`). */
const SAFE_URL = /url\("(?:\/(?!\/)|https?:\/\/)[A-Za-z0-9._~!$&*+,;=:@/%?#-]*"\)/g

/** Why the blocks of `css` (its strings and safe addresses already checked) aren't in the compiler's grammar, or null. */
function grammarProblem(css: string): string | null {
  let at = 0
  let inAtRule = false
  while (at < css.length) {
    if (css[at] === '}') {
      if (!inAtRule) return 'a brace closes a block it did not open'
      inAtRule = false
      at++
      continue
    }
    if (!inAtRule && css.startsWith('@property ', at)) {
      const registration = COLOR_PROPERTY.exec(css.slice(at))
      if (!registration) return `an @property the compiler never writes: ${css.slice(at, at + 80)}`
      if (isReserved(registration[1]!.slice(2), RESERVED_VARIABLE_PREFIXES)) return `a custom property under SHADE's reserved prefixes: ${registration[1]}`
      at += registration[0].length
      continue
    }
    const open = css.indexOf('{', at)
    if (open < 0) return 'text after the last block'
    const head = css.slice(at, open)
    if (head.startsWith('@')) {
      if (inAtRule) return 'an at-rule inside an at-rule'
      const supports = SUPPORTS_HEAD.exec(head)
      if (supports ? propertyOfCss(supports[1]!) === undefined || !nested(supports[2]!) : !AT_HEAD.test(head)) return `an at-rule the compiler never writes: ${head.slice(0, 60)}`
      inAtRule = true
      at = open + 1
      continue
    }
    const variables = VARIABLE_HEADS.has(head)
    if (!variables && !RULE_HEAD.test(head)) return `a selector the compiler never writes: ${head.slice(0, 60)}`
    if (head.startsWith('.') && isReserved(head.slice(1), RESERVED_CLASS_PREFIXES)) return `a class under SHADE's reserved prefixes: ${head.slice(0, 60)}`
    const close = css.indexOf('}', open)
    if (close < 0) return 'a block is left open'
    const body = css.slice(open + 1, close)
    if (body.includes('{')) return 'a block inside a rule'
    for (const declaration of body.split(';')) {
      const colon = declaration.indexOf(':')
      if (colon < 1 || colon === declaration.length - 1) return 'a declaration without a property or a value'
      const property = declaration.slice(0, colon)
      const allowed = variables ? CUSTOM_PROPERTY.test(property) : property === 'container' || propertyOfCss(property) !== undefined
      if (!allowed) return `a property the compiler never writes there: ${property.slice(0, 60)}`
      if (variables && isReserved(property.slice(2), RESERVED_VARIABLE_PREFIXES)) return `a custom property under SHADE's reserved prefixes: ${property}`
    }
    at = close + 1
  }
  return inAtRule ? 'a block is left open' : null
}

/**
 * Why `css` isn't something this compiler could have written, or null. A last check on the output, independent of
 * the writer: no `<` (so it can never close a `<style>` element), no at-rule but `@media`, `@container`, `@supports` and a
 * colour variable's `@property`, no
 * `expression(`, no `url(` but a quoted safe address, no backslash but a hex escape, no `!` (so no `!important`), no
 * custom property under SHADE's reserved prefixes (declared or read), braces that balance, and every
 * block in the compiler's grammar (`grammarProblem`): only its selectors and queries, and only allow-listed
 * properties (custom properties only in the variables' blocks), so an injected `}*{…}` or `}body{…}` is refused.
 */
export function cssProblem(css: string): string | null {
  if (css.includes('<')) return 'it contains <'
  // Safe addresses go first: one may hold an `@` (`hero@2x.webp`), and none holds a quote, backslash or brace.
  const withoutUrls = css.replace(SAFE_URL, '')
  if (/url\(/i.test(withoutUrls)) return 'it contains a url() that is not a quoted safe address'
  if (/@(?!media |container |supports |property --)/.test(withoutUrls)) return 'it contains an at-rule other than @media, @container, @supports or @property'
  if (/expression\s*\(|javascript:|behavior\s*:|-moz-binding/i.test(withoutUrls)) return 'it contains a script-like value'
  if (/\\(?![0-9a-f]{1,6} )/.test(withoutUrls)) return 'it contains a backslash that is not a hex escape'
  // Strings escape `!`, and no keyword, name or number holds one.
  if (withoutUrls.includes('!')) return 'it contains ! (as in !important)'
  // Strings (font families, local styles' keys, `content`, a grid's areas) hold only letters, digits, spaces, dashes,
  // underscores, a key's colon, an empty grid cell's dot and hex escapes, so once they are taken out, no quote may be
  // left and braces can be counted.
  const withoutStrings = withoutUrls.replace(/"(?:[A-Za-z0-9 _:.-]|\\[0-9a-f]{1,6} )*"/g, '')
  if (/["']/.test(withoutStrings)) return 'it contains a quote outside a string'
  if (RESERVED_REFERENCE.test(withoutStrings)) return 'it reads a custom property under SHADE\'s reserved prefixes'
  let depth = 0
  for (const character of withoutStrings) {
    if (character === '{') depth++
    else if (character === '}' && --depth < 0) return 'a brace closes a block it did not open'
  }
  if (depth !== 0) return 'a block is left open'
  // Strings hold no brace or semicolon, and each safe address stands as `url`, so the blocks can be read as they are.
  return grammarProblem(css.replace(SAFE_URL, 'url'))
}
