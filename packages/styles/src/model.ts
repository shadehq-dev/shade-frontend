import type { StyleValue } from './values.ts'

/*
 * A site's styles, kept beside its node trees (decision 0015). The tree only names classes (an element's `classes`,
 * `@shadestack/tree`'s `ClassId`) and has node ids; everything about how they look is here, keyed by class id and node
 * id, the way Webstudio keeps style sources apart from instances. So the tree stays the structure only, and one class
 * can style elements on every page. Node ids are unique only within a tree, so local styles are keyed by the tree's id
 * (the page's, component's or template's record) and then the node's: a copied page, an import or a node given
 * another page's id never picks up that page's local styles.
 *
 * | Part          | What it is                                                                      |
 * | ------------- | ------------------------------------------------------------------------------- |
 * | `breakpoints` | widths where styles change, from a chosen base (desktop-first or mobile-first)  |
 * | `containers`  | container queries: a width range of a container class                          |
 * | `variables`   | colours, sizes, fonts, radii, shadows and numbers, in collections with modes    |
 * | `classes`     | named, reusable styles; their order in the list is their order in the cascade   |
 * | `local`       | one node's own styles, by tree id and node id, after every class                 |
 */

/**
 * The states a rule may be for, in cascade order (`cascade.ts`). Selectors are limited to these and the
 * pseudo-elements: no free selectors.
 */
export const STATES = ['hover', 'focus', 'focus-visible', 'active', 'checked', 'selected', 'expanded', 'current', 'disabled'] as const
export type State = typeof STATES[number]

/**
 * What each state matches, as the compiler writes it inside `:where()`. `checked` holds for a checked checkbox or
 * radio (or a selected option) and for what holds one, such as the label around it: a choice styled as a button.
 * `selected`, `expanded` and `current` hold while the element's `aria-selected`, `aria-expanded` or `aria-current` says
 * so: a tab, a menu's or navigation's button, a link to the page shown.
 */
export const STATE_SELECTORS: Readonly<Record<State, string>> = {
  'hover': ':hover',
  'focus': ':focus',
  'focus-visible': ':focus-visible',
  'active': ':active',
  'checked': ':checked,:has(:checked)',
  // Experimental (decision 0015): what SHADE's widgets say of themselves in ARIA, so a site styles the selected tab,
  // an open menu's or navigation's button, and the link to the page it is on.
  'selected': '[aria-selected="true"]',
  'expanded': '[aria-expanded="true"]',
  'current': '[aria-current]:not([aria-current="false"])',
  'disabled': ':disabled'
}

/** The pseudo-elements a rule may style. */
export const PSEUDO_ELEMENTS = ['before', 'after', 'placeholder', 'marker'] as const
export type PseudoElement = typeof PSEUDO_ELEMENTS[number]

/** The modes a variable collection may have. A `dark` mode applies under `prefers-color-scheme: dark`, and each under `data-shade-mode`. */
export const MODES = ['light', 'dark'] as const
export type Mode = typeof MODES[number]

/** The kinds of variable. */
export const VARIABLE_TYPES = ['color', 'size', 'font', 'radius', 'shadow', 'number'] as const
export type VariableType = typeof VARIABLE_TYPES[number]

/**
 * Where styles start: `desktop-first` styles the widest screens first and each breakpoint below a width
 * (`max-width`), `mobile-first` the narrowest first and each breakpoint from a width up (`min-width`).
 */
export type BreakpointBase = 'desktop-first' | 'mobile-first'

/** A width where styles change: `{ id: 'tablet', width: 991 }`. The base itself is not a breakpoint; it has no width. */
export interface Breakpoint {
  id: string
  /** What the editor shows. Never written to CSS. */
  label?: string | undefined
  /** In CSS pixels: `max-width` when desktop-first, `min-width` when mobile-first. */
  width: number
}

/**
 * A container query: rules under it apply when the nearest element with the `container` class is in this width
 * range. Container queries are on classes only: the class must be a container (`StyleClass.container`).
 */
export interface ContainerQuery {
  id: string
  label?: string | undefined
  /** The container class's id. */
  container: string
  minWidth?: number | undefined
  maxWidth?: number | undefined
}

/** A variable: a custom property `--<name>` with a value per mode of its collection. */
export interface Variable {
  name: string
  type: VariableType
  label?: string | undefined
  /** A value for the collection's default mode is required; another mode without one keeps the default's. */
  values: Partial<Record<Mode, StyleValue>>
}

/** Variables that switch modes together: the colours of a light and a dark theme, say. */
export interface VariableCollection {
  id: string
  label?: string | undefined
  /** The modes this collection has, its default first. A collection without `dark` looks the same in every mode. */
  modes: Mode[]
  variables: Variable[]
}

/** Declarations by CSS property, each from the allow-list (`properties.ts`) with a value of a kind it takes. */
export type Declarations = Record<string, StyleValue>

/**
 * The visitor's settings a rule may be for, in cascade order: Windows' high contrast and other forced colours
 * (`@media (forced-colors:active)`), and a request for less motion (`@media (prefers-reduced-motion:reduce)`).
 */
export const MEDIA_CONDITIONS = ['forced-colors', 'reduced-motion'] as const
export type MediaCondition = typeof MEDIA_CONDITIONS[number]

/**
 * A feature test a rule may be for: the browser takes `property` (from the allow-list) with `value` (a typed value it
 * takes, never a variable or an image), written `@supports (property:value)`, or, with `not`, `@supports not (…)`.
 */
export interface SupportsCondition {
  property: string
  value: StyleValue
  not?: boolean | undefined
}

/**
 * A client island's state a rule may be for: while the text state `state` of the island around the element is `is`,
 * one of its fixed set (`@shadestack/tree`'s `options`). The island's wrapper holds its fixed sets' values as
 * `data-shade-state="picked:site plan:pro"` (`ISLAND_STATE_ATTRIBUTE`), and the rule is written
 * `:where([data-shade-state~="picked:site"]) <selector>`, so it keeps every other rule's specificity. Outside an island
 * with that state it never holds.
 */
export interface IslandCondition {
  state: string
  is: string
}

/** A state's name, as `@shadestack/tree` has it (`Name`), and one of its options (`StateOption`). */
export const ISLAND_STATE_NAME = /^[a-z][A-Za-z0-9]{0,63}$/
export const ISLAND_STATE_OPTION = /^[a-z][a-z0-9-]{0,31}$/

/**
 * Declarations for one context: the base, or one condition (a breakpoint, a container query, a visitor's setting, a
 * feature test or an island's state); a state or none; an element or one of its pseudo-elements. A style has at most
 * one rule per context.
 */
export interface StyleRule {
  breakpoint?: string | undefined
  container?: string | undefined
  media?: MediaCondition | undefined
  supports?: SupportsCondition | undefined
  island?: IslandCondition | undefined
  state?: State | undefined
  pseudo?: PseudoElement | undefined
  declarations: Declarations
}

/** A named, reusable class. Its `id` is what elements name in their `classes` and what their `class` attribute holds. */
export interface StyleClass {
  id: string
  /** What the editor shows (`Card`, `Button primary`). Never written to CSS. */
  name: string
  /** Makes elements with this class a query container (`container-type`), for container queries on it. */
  container?: 'inline-size' | 'size' | undefined
  rules: StyleRule[]
}

/** One node's own styles, after every class in the cascade. */
export interface LocalStyle {
  rules: StyleRule[]
}

export const STYLES_VERSION = 1

/** A site's styles. */
export interface StyleSheet {
  version: typeof STYLES_VERSION
  base: BreakpointBase
  breakpoints: Breakpoint[]
  containers?: ContainerQuery[] | undefined
  /** The viewport range fluid values grow over unless they name their own, in CSS pixels. Default 375–1440. */
  fluid?: { minViewport: number, maxViewport: number } | undefined
  variables: VariableCollection[]
  classes: StyleClass[]
  /** Local styles by tree id, then node id: `{ 'page-1': { hero01: { rules } } }`. */
  local?: Record<string, Record<string, LocalStyle>> | undefined
}

export const DEFAULT_FLUID_RANGE = { minViewport: 375, maxViewport: 1440 } as const

/** An empty sheet with the usual breakpoints, mobile-first (a new site's): tablet from 768 and desktop from 992. */
export function emptyStyleSheet(base: BreakpointBase = 'mobile-first'): StyleSheet {
  const breakpoints = base === 'desktop-first'
    ? [{ id: 'tablet', label: 'Tablet', width: 991 }, { id: 'mobile', label: 'Mobile', width: 767 }]
    : [{ id: 'tablet', label: 'Tablet', width: 768 }, { id: 'desktop', label: 'Desktop', width: 992 }]
  return { version: STYLES_VERSION, base, breakpoints, variables: [], classes: [] }
}
