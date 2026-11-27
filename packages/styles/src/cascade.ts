import { DEFAULT_FLUID_RANGE, MEDIA_CONDITIONS, PSEUDO_ELEMENTS, STATES, type Breakpoint, type IslandCondition, type MediaCondition, type PseudoElement, type State, type StyleRule, type StyleSheet, type SupportsCondition } from './model.ts'
import { supportsCondition } from './serialize.ts'

/*
 * The cascade, in one place: the order rules are written in (`compile.ts`) and the order the origin rules
 * (`origin.ts`) read them in are both `cascadeOrder`, so what the editor shows and what the browser does can't drift
 * apart. Every selector has the same specificity (`ruleSelector`), so this order alone decides which value wins:
 *
 * 1. **States**, outermost: rules without a state first, then hover, focus, focus-visible, active, checked and
 *    disabled. A state wins over every breakpoint's stateless rule, as it would by specificity in hand-written CSS: a
 *    hover colour set at the base still shows on a phone where the phone's own colour is set without a state. A
 *    checked choice keeps its look under the pointer and while pressed; a disabled one looks disabled whatever else
 *    holds.
 * 2. **Conditions**: the base (no breakpoint), then each breakpoint in cascade order (widest first desktop-first,
 *    narrowest first mobile-first), then the container queries in their listed order, then the visitor's settings
 *    (forced colours, then reduced motion), then the feature tests (`@supports`), all at one rank, so between two of
 *    them that hold the later source wins, then an island's state (`island`), all at one rank too. A rule has at
 *    most one condition, so a setting, a test or an island's state wins over every width.
 * 3. **Sources**: the classes in their listed order, then local styles: a node's own styles win over its classes
 *    in the same state and condition. So a class's tablet value wins over a node's own base value on a tablet, as
 *    in Webstudio and in hand-written CSS with media queries; the origin rules say so (`class`), and the editor sets
 *    the node's own value at the tablet to win there (decision 0015).
 * 4. Pseudo-elements last; they style other boxes, so their place only keeps the output stable.
 *
 * Several states can hold at once, as the browser matches them: `:focus-visible` only ever with `:focus`, and a
 * pointer press (`:active`) with `:hover`. Among the states that hold, the later one in this order wins.
 */

/** Where a rule comes from: a class (by id) or a node's local styles (by its tree's id and its node id). */
export type StyleSource = { kind: 'class', id: string } | { kind: 'local', treeId: string, nodeId: string }

/** A rule with where it comes from and its place in the cascade. */
export interface PlacedRule {
  source: StyleSource
  rule: StyleRule
  /** [state, condition, source, pseudo]: compared in that order. */
  rank: readonly [number, number, number, number]
}

/** The breakpoints in cascade order: widest first when desktop-first (`max-width`), narrowest first when mobile-first. */
export function breakpointsInOrder(styles: Pick<StyleSheet, 'base' | 'breakpoints'>): Breakpoint[] {
  return [...styles.breakpoints].sort((a, b) => styles.base === 'desktop-first' ? b.width - a.width : a.width - b.width)
}

/** The rank of a state (0 for none) and a pseudo-element (0 for the element itself). */
export const stateRank = (state: State | undefined): number => state ? STATES.indexOf(state) + 1 : 0
export const pseudoRank = (pseudo: PseudoElement | undefined): number => pseudo ? PSEUDO_ELEMENTS.indexOf(pseudo) + 1 : 0

/**
 * Ranks the conditions of a sheet: the base 0, the breakpoints from 1 in cascade order, then the container queries,
 * the visitor's settings in `MEDIA_CONDITIONS`' order, the feature tests, all of them one rank, and the island's
 * states, one rank after them.
 */
export function conditionRanks(styles: StyleSheet): (rule: Pick<StyleRule, 'breakpoint' | 'container' | 'media' | 'supports' | 'island'>) => number {
  const ranks = new Map<string, number>()
  breakpointsInOrder(styles).forEach((breakpoint, index) => ranks.set(`b:${breakpoint.id}`, index + 1))
  const offset = styles.breakpoints.length + 1
  const containers = styles.containers ?? []
  containers.forEach((query, index) => ranks.set(`c:${query.id}`, offset + index))
  const media = offset + containers.length
  return (rule) => {
    if (rule.breakpoint !== undefined) return ranks.get(`b:${rule.breakpoint}`)!
    if (rule.container !== undefined) return ranks.get(`c:${rule.container}`)!
    if (rule.media !== undefined) return media + MEDIA_CONDITIONS.indexOf(rule.media)
    if (rule.supports !== undefined) return media + MEDIA_CONDITIONS.length
    if (rule.island !== undefined) return media + MEDIA_CONDITIONS.length + 1
    return 0
  }
}

/** A feature test's key: its condition as CSS writes it (`not (mask-image:none)`), for telling tests apart. */
export const supportsKey = (styles: Pick<StyleSheet, 'fluid'>, supports: SupportsCondition): string =>
  supportsCondition(supports, { fluid: styles.fluid ?? DEFAULT_FLUID_RANGE }) ?? ''

/** The nodes with local styles, in the order they are written: by tree id, then node id (sorted, so the output is stable). */
export function localStyleNodes(styles: StyleSheet): { treeId: string, nodeId: string }[] {
  const local = styles.local ?? {}
  return Object.keys(local).sort().flatMap(treeId => Object.keys(local[treeId]!).sort().map(nodeId => ({ treeId, nodeId })))
}

const compareRanks = (a: PlacedRule, b: PlacedRule) => {
  for (let index = 0; index < 4; index++) {
    const difference = a.rank[index]! - b.rank[index]!
    if (difference !== 0) return difference
  }
  return 0
}

/** Every rule of validated styles, in cascade order. Later rules win. */
export function cascadeOrder(styles: StyleSheet): PlacedRule[] {
  const condition = conditionRanks(styles)
  const placed: PlacedRule[] = []
  const place = (source: StyleSource, sourceRank: number, rules: readonly StyleRule[]) => {
    for (const rule of rules) placed.push({ source, rule, rank: [stateRank(rule.state), condition(rule), sourceRank, pseudoRank(rule.pseudo)] })
  }
  styles.classes.forEach((style, index) => place({ kind: 'class', id: style.id }, index, style.rules))
  const local = styles.local ?? {}
  localStyleNodes(styles).forEach(({ treeId, nodeId }, index) => place({ kind: 'local', treeId, nodeId }, styles.classes.length + index, local[treeId]![nodeId]!.rules))
  return placed.sort(compareRanks)
}

/**
 * What the editor previews: a breakpoint (null or absent: the base), a state, a pseudo-element, and the container
 * queries, visitor's settings and feature tests that hold (the editor knows the container's width).
 */
export interface StyleContext {
  breakpoint?: string | null | undefined
  /** The state previewed (or edited). The states that hold with it are `states`, else `IMPLIED_STATES`'. */
  state?: State | null | undefined
  /**
   * Every state that holds, as the browser would match them: `['focus', 'focus-visible']` for keyboard focus,
   * `['hover', 'active']` for a mouse press. Without it, `state` and the states it implies (`activeStates`).
   */
  states?: readonly State[] | undefined
  pseudo?: PseudoElement | null | undefined
  containers?: readonly string[] | undefined
  /** The visitor's settings that hold (`forced-colors`, `reduced-motion`). */
  media?: readonly MediaCondition[] | undefined
  /** The feature tests that hold, by `supportsKey`. */
  supports?: readonly string[] | undefined
  /** The island's states that hold, by `islandKey` (`picked:site`). */
  islands?: readonly string[] | undefined
}

/** An island condition's key: `state:is`, the token its wrapper's `data-shade-state` holds while it holds. */
export const islandKey = (island: IslandCondition): string => `${island.state}:${island.is}`

/**
 * The states that hold with a state when nothing else is said: `:focus-visible` only ever matches a focused element,
 * and the usual `:active` is a pointer press over the element. A keyboard press (`active` with `focus`) or a disabled
 * element under the pointer (`disabled` with `hover`) is passed as `states`.
 */
export const IMPLIED_STATES: Readonly<Record<State, readonly State[]>> = {
  'hover': ['hover'],
  'focus': ['focus'],
  'focus-visible': ['focus', 'focus-visible'],
  'active': ['hover', 'active'],
  'checked': ['checked'],
  'selected': ['selected'],
  'expanded': ['expanded'],
  'current': ['current'],
  'disabled': ['disabled']
}

/** The states that hold in a context: its `states` (with its `state`), else its `state` and what that implies. */
export function activeStates(context: Pick<StyleContext, 'state' | 'states'>): State[] {
  const states = new Set<State>(context.states ?? (context.state ? IMPLIED_STATES[context.state] : []))
  if (context.state) states.add(context.state)
  return STATES.filter(state => states.has(state))
}

/**
 * Whether a rule applies in a context: the same pseudo-element; no state or one that holds (`activeStates`); the base
 * or a breakpoint at or before the context's in cascade order (desktop-first, a phone also gets the tablet's styles);
 * no container query, setting or feature test, or one that holds.
 */
export function ruleApplies(styles: StyleSheet, rule: StyleRule, context: StyleContext): boolean {
  if ((rule.pseudo ?? null) !== (context.pseudo ?? null)) return false
  if (rule.state !== undefined && !activeStates(context).includes(rule.state)) return false
  if (rule.container !== undefined && !(context.containers ?? []).includes(rule.container)) return false
  if (rule.media !== undefined && !(context.media ?? []).includes(rule.media)) return false
  if (rule.supports !== undefined && !(context.supports ?? []).includes(supportsKey(styles, rule.supports))) return false
  if (rule.island !== undefined && !(context.islands ?? []).includes(islandKey(rule.island))) return false
  if (rule.breakpoint === undefined) return true
  if (!context.breakpoint) return false
  const order = breakpointsInOrder(styles).map(breakpoint => breakpoint.id)
  const at = order.indexOf(context.breakpoint)
  return at >= 0 && order.indexOf(rule.breakpoint) <= at
}
