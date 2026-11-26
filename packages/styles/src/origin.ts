import { breakpointsInOrder, cascadeOrder, islandKey, ruleApplies, supportsKey, type StyleContext, type StyleSource } from './cascade.ts'
import type { IslandCondition, MediaCondition, Mode, StyleRule, StyleSheet, SupportsCondition, VariableType } from './model.ts'
import { own } from './names.ts'
import { INHERITED } from './properties.ts'
import { findVariable, resolveValue, sheetModes } from './variables.ts'
import type { StyleValue } from './values.ts'

/*
 * Where a value comes from, for the editor's indicators (C3): for one element (its classes and node id), one property
 * and what the editor is editing (a class or the node's local styles, at a breakpoint, in a state), which value wins
 * and from where. It reads the cascade through `cascadeOrder` and `ruleApplies`, the same functions the compiler
 * writes the CSS in, so the indicator always tells what the browser will do.
 */

/**
 * An element as styles see it: its classes (the tree's `classes`), and its tree's id and node id (for its local
 * styles, which are keyed by both).
 */
export interface StyledElement {
  treeId?: string | undefined
  nodeId?: string | undefined
  classes: readonly string[]
}

/**
 * What the editor is editing: a source's rule at a breakpoint (or the base), under a container query, or for a
 * visitor's setting, a feature test or an island's state; in a state; on the element or one of its pseudo-elements. `breakpoint` is also
 * the screen previewed; `containers` the container queries that hold in the preview (the edited one always does); `states` the states that hold with the edited one,
 * as the browser would match them (by default `IMPLIED_STATES`: editing `focus-visible` previews `focus` too).
 */
export interface Editing extends StyleContext {
  source: StyleSource
  /** The container query of the edited rule, when it is under one. */
  container?: string | null | undefined
  /** The visitor's setting the edited rule is for, when it is for one (it holds in the preview). */
  setting?: MediaCondition | null | undefined
  /** The feature test the edited rule is for, when it is for one (it holds in the preview). */
  test?: SupportsCondition | null | undefined
  /** The island's state the edited rule is for, when it is for one (it holds in the preview). */
  island?: IslandCondition | null | undefined
}

/**
 * How the winning value relates to what is being edited, so the editor can mark it:
 * - `here`: set on the edited source in exactly this context (it can be changed or cleared here);
 * - `breakpoint`: the edited source, from another breakpoint (the base or a wider screen desktop-first);
 * - `container`: the edited source, under a container query that holds;
 * - `condition`: the edited source, for a visitor's setting, a feature test or an island's state that holds;
 * - `state`: the edited source without the state being edited, or in another state that holds with it (a hover style
 *   starts from the stateless one; a `focus-visible` style from the `focus` one);
 * - `class`: another class on the element;
 * - `local`: the element's own local styles, which win over the class being edited;
 * - `none`: nothing sets it. For an inherited property (`inherits`), the value comes from an ancestor.
 */
export type OriginKind = 'here' | 'breakpoint' | 'container' | 'condition' | 'state' | 'class' | 'local' | 'none'

/** One value that applies to the element in this context, where it is set, and whether it wins. */
export interface Contribution {
  source: StyleSource
  breakpoint?: string | undefined
  container?: string | undefined
  media?: MediaCondition | undefined
  supports?: SupportsCondition | undefined
  island?: IslandCondition | undefined
  state?: StyleRule['state']
  value: StyleValue
  wins: boolean
}

/** A variable the winning value refers to, with what it comes to in each of the sheet's modes. */
export interface VariableOrigin {
  name: string
  type: VariableType
  collection: string
  /** Per mode: what the reference comes to after following the variables in between (null when broken). */
  values: Partial<Record<Mode, StyleValue | null>>
  /** The variables followed, first the one referenced. */
  chain: string[]
}

export interface Origin {
  property: string
  kind: OriginKind
  /** The winning value as set (a `var` stays a `var`; see `variable`), or null when nothing sets it. */
  value: StyleValue | null
  /** Where the winning value is set. */
  from: Contribution | null
  /** When the winning value is a variable. */
  variable: VariableOrigin | null
  /** Whether the edited source sets it in exactly this context but loses (to local styles, or a later class). */
  overridden: boolean
  /** Every value that applies, in cascade order; the last one wins. */
  contributions: Contribution[]
  /** Whether children inherit it, so with nothing set it comes from an ancestor. */
  inherits: boolean
}

function sameSource(a: StyleSource, b: StyleSource): boolean {
  if (a.kind === 'class' || b.kind === 'class') return a.kind === b.kind && (a as { id: string }).id === (b as { id: string }).id
  return a.treeId === b.treeId && a.nodeId === b.nodeId
}

/** Whether the element has this source: one of its classes in the sheet, or its own local styles (same tree and node). */
function elementHas(styles: StyleSheet, element: StyledElement, source: StyleSource): boolean {
  if (source.kind === 'local') {
    return source.treeId === element.treeId && source.nodeId === element.nodeId && own(own(styles.local, source.treeId), source.nodeId) !== undefined
  }
  return element.classes.includes(source.id)
}

/** The contributions to every property for an element in a context, in cascade order. */
function contributions(styles: StyleSheet, element: StyledElement, editing: Editing): Map<string, Contribution[]> {
  const byProperty = new Map<string, Contribution[]>()
  const context: StyleContext = {
    ...editing,
    containers: [...(editing.containers ?? []), ...(editing.container ? [editing.container] : [])],
    media: [...(editing.media ?? []), ...(editing.setting ? [editing.setting] : [])],
    supports: [...(editing.supports ?? []), ...(editing.test ? [supportsKey(styles, editing.test)] : [])],
    islands: [...(editing.islands ?? []), ...(editing.island ? [islandKey(editing.island)] : [])]
  }
  // The edited source counts as on the element, so a class being added shows what it would do.
  for (const { source, rule } of cascadeOrder(styles)) {
    if (!elementHas(styles, element, source) && !sameSource(source, editing.source)) continue
    if (!ruleApplies(styles, rule, context)) continue
    for (const property of Object.keys(rule.declarations)) {
      const list = byProperty.get(property) ?? []
      list.push({ source, breakpoint: rule.breakpoint, container: rule.container, media: rule.media, supports: rule.supports, island: rule.island, state: rule.state, value: rule.declarations[property]!, wins: false })
      byProperty.set(property, list)
    }
  }
  for (const list of byProperty.values()) list[list.length - 1]!.wins = true
  return byProperty
}

/**
 * Whether a contribution is from the condition being edited: its container query, setting, feature test or island's state, else its
 * breakpoint (or the base).
 */
function sameCondition(styles: StyleSheet, item: Contribution, editing: Editing): boolean {
  if (editing.container) return item.container === editing.container
  if (editing.setting) return item.media === editing.setting
  if (editing.test) return item.supports !== undefined && supportsKey(styles, item.supports) === supportsKey(styles, editing.test)
  if (editing.island) return item.island !== undefined && islandKey(item.island) === islandKey(editing.island)
  return item.container === undefined && item.media === undefined && item.supports === undefined && item.island === undefined && (item.breakpoint ?? null) === (editing.breakpoint ?? null)
}

function kindOf(styles: StyleSheet, winner: Contribution, editing: Editing): OriginKind {
  if (!sameSource(winner.source, editing.source)) return winner.source.kind === 'local' ? 'local' : 'class'
  if ((winner.state ?? null) !== (editing.state ?? null)) return 'state'
  if (sameCondition(styles, winner, editing)) return 'here'
  if (winner.container !== undefined) return 'container'
  return winner.media !== undefined || winner.supports !== undefined || winner.island !== undefined ? 'condition' : 'breakpoint'
}

function variableOrigin(styles: StyleSheet, value: StyleValue): VariableOrigin | null {
  if (value.kind !== 'var') return null
  const found = findVariable(styles, value.name)
  if (!found) return null
  const values: VariableOrigin['values'] = {}
  let chain: string[] = []
  for (const mode of sheetModes(styles)) {
    const resolved = resolveValue(styles, value, mode)
    values[mode] = resolved.value
    if (resolved.chain.length > chain.length) chain = resolved.chain
  }
  return { name: value.name, type: found.variable.type, collection: found.collection.id, values, chain }
}

function originFrom(styles: StyleSheet, property: string, list: Contribution[], editing: Editing): Origin {
  const winner = list.at(-1) ?? null
  const isHere = (item: Contribution) => sameSource(item.source, editing.source)
    && (item.state ?? null) === (editing.state ?? null) && sameCondition(styles, item, editing)
  const kind = winner ? kindOf(styles, winner, editing) : 'none'
  return {
    property,
    kind,
    value: winner?.value ?? null,
    from: winner,
    variable: winner ? variableOrigin(styles, winner.value) : null,
    overridden: kind !== 'here' && list.some(isHere),
    contributions: list,
    inherits: INHERITED.has(property)
  }
}

/** Where `property`'s value comes from for `element` while editing `editing`. Takes validated styles. */
export function originOf(styles: StyleSheet, element: StyledElement, editing: Editing, property: string): Origin {
  return originFrom(styles, property, contributions(styles, element, editing).get(property) ?? [], editing)
}

/** The origin of every property something sets for `element` in this context, by property. */
export function originsOf(styles: StyleSheet, element: StyledElement, editing: Editing): Map<string, Origin> {
  const origins = new Map<string, Origin>()
  for (const [property, list] of contributions(styles, element, editing)) origins.set(property, originFrom(styles, property, list, editing))
  return origins
}

/** The breakpoints a value at `breakpoint` reaches: itself and every one after it in the cascade (for "also applies to"). */
export function breakpointsReached(styles: StyleSheet, breakpoint: string | null): string[] {
  const order = breakpointsInOrder(styles).map(item => item.id)
  if (breakpoint === null) return order
  const at = order.indexOf(breakpoint)
  return at < 0 ? [] : order.slice(at)
}
