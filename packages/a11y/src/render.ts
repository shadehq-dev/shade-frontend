import { attributeSpec, ClassId, isAllowedTag, isEventAttribute, isWidgetName, WIDGETS, type ComponentNode, type EachNode, type ElementNode, type EmbedNode, type Expression, type IfNode, type IslandNode, type JsonValue, type NodeTree, type SlotNode, type TextNode, type TreeNode, type Value, type WidgetName } from '@shadestack/tree'
import { DEFAULT_LIMITS, MAX_RENDERED_DEPTH, type ComponentEntry, type InstanceStep, type NodeLocation } from './model.ts'
import { quote, type Reporter } from './report.ts'

/*
 * The page as it renders, for the rules to read (decision 0015). The checker reaches where Webflow's audit stops:
 * - **inside components**: an instance is replaced by its component's tree, with the instance's slot content where
 *   the component's slots stand (or their fallback), its properties resolved where a binding reads `props.<name>`,
 *   and its classes on the component's top elements;
 * - **through every branch**: an If keeps both its branches and an Each its items and its `empty` branch, each with
 *   the choice that leads to it (`Choice`), so a rule can check every branch and tell content that may render
 *   together from content that can't (`exclusive`), and content that repeats with a list's items (`repeated`).
 *   An If whose condition is known (a literal, or a property the instance sets) keeps only the branch it shows.
 *
 * Every rendered node keeps where it comes from (`NodeLocation`): the tree that holds it (the page's, a layout
 * part's, or a component's, by its tree id), and the instances on the way. Slot content stays the outer tree's: a
 * page's text in a card's slot is the page's node, though it renders inside the card.
 *
 * The expansion is iterative and bounded: at most `maxRenderedNodes` rendered nodes, `WORK_PER_NODE` times as many
 * steps (every node read is one, also those that render nothing of their own: an instance, a slot, an If whose
 * condition is known), `maxComponentDepth` nested instances and `MAX_RENDERED_DEPTH` levels. Past a limit the page is
 * refused (`too-large`), never checked in part, so a component that uses itself or a library built to multiply (ten
 * instances of a component holding ten instances of another…, down to one that renders nothing) can't make the check
 * slow or let it pass. Within the limits the rules may recurse.
 *
 * Inside an instance, a property it doesn't set and the component has no default for is known to be unset (it
 * renders nothing), not unknown: a button that shows `props.label` is empty where the label is left out. An
 * attribute that comes to nothing (null, or an unset property) is left out, as renderers leave it out (B4's contract,
 * pinned by `@shadestack/render/renderer-contract.json`): an `alt` bound to an unset property is no alt at all.
 */

/** The choice that leads into one branch: an If's `then` or `else`, an Each's `items` (which repeat) or `empty`. */
export interface Choice {
  /** The branching node's occurrence on the rendered page (a component used twice has two). */
  key: number
  branch: 'then' | 'else' | 'items' | 'empty'
  repeats: boolean
}

/** A value as far as it is known when the page is checked: a literal, or a binding the checker resolved. */
export type Known = { known: true, value: unknown } | { known: false }

interface RenderedBase {
  ref: NodeLocation
  /** The choices that lead to it, outermost first. */
  choices: readonly Choice[]
  /** The nearest element around it (If, Each and slots render none of their own). */
  parent: RenderedElement | null
  /** Its place in document order. */
  order: number
}

export interface RenderedElement extends RenderedBase {
  kind: 'element'
  tag: string
  /**
   * `island`: the wrapper an island renders; `main`: the layout's `<main>` around the page; `widget`: one of SHADE's
   * accessible widgets (`shade:navigation`…), whose markup and ARIA are SHADE's. Not the editor's nodes.
   */
  synthetic?: 'island' | 'main' | 'widget' | undefined
  attributes: ReadonlyMap<string, Known>
  /** Its style classes, with an instance's on a component's top elements. */
  classes: readonly string[]
  /** Its local styles' keys (decision 0015): its own `[tree id, node id]`, with an instance's on a component's top elements. */
  local: readonly (readonly [string, string])[]
  /** The events it answers (decision 0015: `click`, `keydown`…), inside a client island. */
  events: readonly string[]
  children: RenderedNode[]
  /** A navigation's `foldAt` (`shade:navigation`): the breakpoint it folds at, or `none`. */
  foldAt?: string | undefined
  /** A widget's instance's classes for its named parts, for the tabs or menu items inside it. */
  parts?: Readonly<Record<string, readonly string[]>> | undefined
}

export interface RenderedText extends RenderedBase {
  kind: 'text'
  value: Known
}

interface RenderedIf extends RenderedBase {
  kind: 'if'
  key: number
  then: RenderedNode[]
  else: RenderedNode[]
}

interface RenderedEach extends RenderedBase {
  kind: 'each'
  key: number
  items: RenderedNode[]
  empty: RenderedNode[]
}

/**
 * Content the checker can't see into: an embed, a code component (registered in a frontend's repository), or a labelled
 * icon (`shade:icon` with a `label`: an image with that name).
 */
export interface RenderedOpaque extends RenderedBase {
  kind: 'opaque'
  what: 'embed' | 'code-component' | 'icon'
}

export type RenderedNode = RenderedElement | RenderedText | RenderedIf | RenderedEach | RenderedOpaque

export interface RenderedPage {
  nodes: RenderedNode[]
  /** Every element, in document order. */
  elements: RenderedElement[]
  /** Every text, in document order. */
  texts: RenderedText[]
  /** The elements with each literal id. */
  ids: ReadonlyMap<string, RenderedElement[]>
}

/**
 * A library component as the expansion reads it: its tree already read and checked, null when it couldn't be, or
 * undefined for a code component (one the library marks `code: true`).
 */
export type LoadedComponent = Omit<ComponentEntry, 'tree' | 'code'> & { tree?: NodeTree | null | undefined }

/** What the expansion needs: the parts in order, and a way to read a component's checked tree. */
interface RenderInput {
  parts: readonly { id: string, tree: NodeTree, main?: boolean }[]
  /** The component by name, its tree already checked; undefined when there is none. */
  component: (name: string) => LoadedComponent | undefined
  maxRenderedNodes?: number
  maxComponentDepth?: number
}

/** What a binding inside a component reads: the instance's properties, each with the scope it was written in. */
interface Scope {
  owner: { treeId: string, component?: string, instances: readonly InstanceStep[] }
  props: ReadonlyMap<string, { value: Value<JsonValue>, scope: Scope }> | null
  defaults: Readonly<Record<string, JsonValue>>
  slots: ReadonlyMap<string, { nodes: readonly TreeNode[], scope: Scope }> | null
  /** The components around, innermost last, to refuse a component that contains itself. */
  chain: readonly string[]
}

/** An instance's classes and local styles, for the top elements of its component's tree. */
interface RootStyle {
  classes: readonly string[]
  local: readonly (readonly [string, string])[]
}

interface Task {
  node: TreeNode
  scope: Scope
  out: RenderedNode[]
  parent: RenderedElement | null
  choices: readonly Choice[]
  root: RootStyle | null
  depth: number
}

/** The most bindings followed through properties (`props.a` set to `props.b` set to …). */
const MAX_HOPS = 32

/**
 * What a binding comes to when it can be known: a literal expression, or `props.<name>` set by the instance (or by an
 * instance around it, through any number of components). Inside an instance, a property it doesn't set and that has
 * no default is known to be unset (`undefined`: it renders nothing). Any other binding (an entry's field, a longer
 * path such as `props.link.href`) is unknown.
 */
function resolveBinding(expression: Expression, scope: Scope | null): Known {
  let current: Expression = expression
  let at = scope
  // The properties read on the way out, innermost first. Where one is unset, its component's default applies; with
  // none the value is undefined, and on the way back in the next component with a default for the property it was
  // given uses that default (a component takes its default for an undefined value).
  const read: { name: string, defaults: Readonly<Record<string, JsonValue>> }[] = []
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    if (current.type === 'literal') return { known: true, value: current.value }
    if (current.type !== 'path' || current.root !== 'props' || current.keys.length !== 1 || !at?.props) return { known: false }
    const name = current.keys[0]!
    read.push({ name, defaults: at.defaults })
    const set = at.props.get(name)
    if (!set) {
      const fallback = read.findLast(entry => Object.hasOwn(entry.defaults, entry.name))
      return { known: true, value: fallback ? fallback.defaults[fallback.name] : undefined }
    }
    if (set.value.kind === 'literal') return { known: true, value: set.value.value }
    current = set.value.expression
    at = set.scope
  }
  return { known: false }
}

const resolve = (value: Value<unknown>, scope: Scope): Known => value.kind === 'literal' ? { known: true, value: value.value } : resolveBinding(value.expression, scope)

class TooLarge extends Error {}

/**
 * The steps the expansion may take per rendered node it allows. Every node it reads is a step, so content that renders
 * nothing of its own (an instance, a slot, a known If) still costs, and a library built to multiply is refused.
 */
const WORK_PER_NODE = 4

/** Whether a resolved attribute comes to nothing, so the renderer leaves it out. */
const nothing = (value: Known): boolean => value.known && (value.value === null || value.value === undefined)

/**
 * The expansion in progress: what `renderPage` builds, and the counters and work stack its steps share. A step reads
 * one task off `stack`, adds what it renders to the lists, and pushes the tasks for what is inside it.
 */
interface Expansion {
  readonly reporter: Reporter
  readonly maxNodes: number
  readonly maxComponents: number
  readonly component: RenderInput['component']
  readonly nodes: RenderedNode[]
  readonly elements: RenderedElement[]
  readonly texts: RenderedText[]
  readonly ids: Map<string, RenderedElement[]>
  readonly stack: Task[]
  /** The rendered nodes so far: the next one's place in document order. */
  order: number
  /** The branching nodes so far (Ifs and Eachs): the next one's key. */
  keys: number
}

/** The next rendered node's place in document order; past the limit the page is refused. */
function count(state: Expansion): number {
  if (state.order >= state.maxNodes) throw new TooLarge(`The rendered page has more than ${state.maxNodes} nodes, components and every branch counted: split it, or use fewer nested components`)
  return state.order++
}

function location(scope: Scope, nodeId: string): NodeLocation {
  return {
    treeId: scope.owner.treeId,
    nodeId,
    ...(scope.owner.component ? { component: scope.owner.component } : {}),
    instances: scope.owner.instances
  }
}

/** Stacks a list's nodes so that the first is read first. */
function push(state: Expansion, list: readonly TreeNode[], task: Omit<Task, 'node'>): void {
  for (let index = list.length - 1; index >= 0; index--) state.stack.push({ ...task, node: list[index]! })
}

/**
 * Stacks the parts in order: the layout's before, the page (in the layout's <main> when it wraps it), the layout's
 * after.
 */
function seedParts(state: Expansion, parts: RenderInput['parts']): void {
  for (let part = parts.length - 1; part >= 0; part--) {
    const { id, tree, main } = parts[part]!
    const scope: Scope = { owner: { treeId: id, instances: [] }, props: null, defaults: {}, slots: null, chain: [] }
    if (main) {
      state.stack.push({ node: { id: '', type: 'element', tag: 'main', children: [...tree.nodes] }, scope, out: state.nodes, parent: null, choices: [], root: null, depth: 0 })
    } else {
      push(state, tree.nodes, { scope, out: state.nodes, parent: null, choices: [], root: null, depth: 0 })
    }
  }
}

/** Why the tree's allow-lists refuse the element, as the message to report; undefined when they don't. */
function elementRefusal(node: ElementNode): string | undefined {
  const refused = !isAllowedTag(node.tag)
    ? `<${node.tag}> is not an allowed tag`
    : Object.keys(node.attributes ?? {}).find(name => isEventAttribute(name) || !attributeSpec(node.tag, name))
  if (!refused) return undefined
  return `This tree was not validated: ${refused.startsWith('<') ? refused : `<${node.tag}> does not take the attribute ${refused}`}`
}

/** The element's attributes as far as they are known, leaving out those that come to nothing. */
function resolveAttributes(node: ElementNode, scope: Scope): Map<string, Known> {
  const attributes = new Map<string, Known>()
  for (const [name, value] of Object.entries(node.attributes ?? {})) {
    const resolved = resolve(value, scope)
    if (!nothing(resolved)) attributes.set(name, resolved)
  }
  return attributes
}

/** Lists the element under its id, when the id is a literal. */
function indexId(state: Expansion, element: RenderedElement): void {
  const id = element.attributes.get('id')
  if (id?.known && typeof id.value === 'string') {
    const list = state.ids.get(id.value) ?? []
    list.push(element)
    state.ids.set(id.value, list)
  }
}

function expandElement(state: Expansion, task: Task, node: ElementNode): void {
  const { scope, out, parent, choices, root, depth } = task
  const ref = location(scope, node.id)
  // The tree's allow-lists again: a tree that never passed validateTree is refused, not read as harmless.
  const refusal = elementRefusal(node)
  if (refusal) {
    state.reporter.add('input', { ref, order: state.order }, refusal)
    return
  }
  const attributes = resolveAttributes(node, scope)
  const element: RenderedElement = {
    kind: 'element',
    tag: node.tag,
    ...(node.id === '' ? { synthetic: 'main' as const } : {}),
    attributes,
    classes: [...node.classes ?? [], ...root?.classes ?? []],
    local: [...node.id === '' ? [] : [[scope.owner.treeId, node.id] as const], ...root?.local ?? []],
    events: (node.events ?? []).map(handler => handler.on),
    children: [],
    ref,
    choices,
    parent,
    order: count(state)
  }
  out.push(element)
  state.elements.push(element)
  indexId(state, element)
  push(state, node.children ?? [], { scope, out: element.children, parent: element, choices, root: null, depth: depth + 1 })
}

function expandText(state: Expansion, task: Task, node: TextNode): void {
  const { scope, out, parent, choices } = task
  const text: RenderedText = { kind: 'text', value: resolve(node.value, scope), ref: location(scope, node.id), choices, parent, order: count(state) }
  out.push(text)
  state.texts.push(text)
}

function expandIf(state: Expansion, task: Task, node: IfNode): void {
  const { scope, out, parent, choices, root, depth } = task
  const condition = resolve(node.condition, scope)
  if (condition.known && typeof condition.value === 'boolean') {
    // Known: only the branch it shows renders, with no choice.
    push(state, condition.value ? node.then : node.else ?? [], { scope, out, parent, choices, root, depth: depth + 1 })
    return
  }
  const key = state.keys++
  const branch: RenderedIf = { kind: 'if', key, then: [], else: [], ref: location(scope, node.id), choices, parent, order: count(state) }
  out.push(branch)
  push(state, node.else ?? [], { scope, out: branch.else, parent, choices: [...choices, { key, branch: 'else', repeats: false }], root, depth: depth + 1 })
  push(state, node.then, { scope, out: branch.then, parent, choices: [...choices, { key, branch: 'then', repeats: false }], root, depth: depth + 1 })
}

function expandEach(state: Expansion, task: Task, node: EachNode): void {
  const { scope, out, parent, choices, root, depth } = task
  const key = state.keys++
  const loop: RenderedEach = { kind: 'each', key, items: [], empty: [], ref: location(scope, node.id), choices, parent, order: count(state) }
  out.push(loop)
  push(state, node.empty ?? [], { scope, out: loop.empty, parent, choices: [...choices, { key, branch: 'empty', repeats: false }], root, depth: depth + 1 })
  push(state, node.children, { scope, out: loop.items, parent, choices: [...choices, { key, branch: 'items', repeats: true }], root, depth: depth + 1 })
}

function expandIsland(state: Expansion, task: Task, node: IslandNode): void {
  const { scope, out, parent, choices, root, depth } = task
  const wrapper: RenderedElement = {
    kind: 'element',
    tag: 'div',
    synthetic: 'island',
    attributes: new Map(),
    classes: [],
    local: [],
    events: [],
    children: [],
    ref: location(scope, node.id),
    choices,
    parent,
    order: count(state)
  }
  out.push(wrapper)
  state.elements.push(wrapper)
  push(state, node.children, { scope, out: wrapper.children, parent: wrapper, choices, root, depth: depth + 1 })
}

function expandSlot(state: Expansion, task: Task, node: SlotNode): void {
  const { scope, out, parent, choices, root, depth } = task
  const filled = scope.slots?.get(node.name)
  if (filled && filled.nodes.length) push(state, filled.nodes, { scope: filled.scope, out, parent, choices, root: null, depth: depth + 1 })
  else push(state, node.fallback ?? [], { scope, out, parent, choices, root, depth: depth + 1 })
}

function expandEmbed(state: Expansion, task: Task, node: EmbedNode): void {
  const { scope, out, parent, choices } = task
  const opaque: RenderedOpaque = { kind: 'opaque', what: 'embed', ref: location(scope, node.id), choices, parent, order: count(state) }
  out.push(opaque)
  state.reporter.add('embed-unchecked', opaque, 'This embed is raw HTML the checker can\'t see into: check its headings, alt texts, labels and contrast by hand')
}

/**
 * SHADE's accessible widgets (decision 0016) render their own markup and ARIA, which the renderer's tests hold; what
 * the page puts in their slots is checked here, in their order. An icon is a name when labelled and nothing when not
 * (hidden from screen readers).
 */
function expandWidget(state: Expansion, task: Task, node: ComponentNode): void {
  const { scope, out, parent, choices, depth } = task
  const ref = location(scope, node.id)
  const widget = WIDGETS[node.component as WidgetName] as { slots: Record<string, unknown> } | undefined
  if (!widget) {
    state.reporter.add('component-missing', { ref, order: state.order }, `There is no widget "${node.component}", so the checker can't see what this instance renders`)
    return
  }
  // This year is text.
  if (node.component === 'shade:year') {
    const year: RenderedText = { kind: 'text', value: { known: true, value: '2000' }, ref, choices, parent, order: count(state) }
    out.push(year)
    state.texts.push(year)
    return
  }
  if (node.component === 'shade:icon') {
    if (node.props?.label !== undefined) out.push({ kind: 'opaque', what: 'icon', ref, choices, parent, order: count(state) })
    return
  }
  const own = classIds(node.classes)
  // A tab's and a menu item's parts are the tabs' or menu's around them.
  const partsOf = (name: string): readonly string[] => {
    const parts = node.component === 'shade:tab' || node.component === 'shade:menu-item' ? parent?.parts : node.parts
    return classIds(parts && Object.hasOwn(parts, name) ? parts[name] : undefined)
  }
  const element = (tag: string, classes: readonly string[], into: RenderedNode[], at: RenderedElement | null, extra: Partial<RenderedElement> = {}): RenderedElement => {
    const made: RenderedElement = { kind: 'element', tag, synthetic: 'widget', attributes: new Map(), classes, local: [], events: [], children: [], ref, choices, parent: at, order: count(state), ...extra }
    into.push(made)
    state.elements.push(made)
    return made
  }
  // A label the widget shows in one of its parts, when the instance gives it (without it the site's words, which the
  // checker doesn't have, say it), as text in an element with that part's classes.
  const label = (prop: string, classes: readonly string[], into: RenderedElement) => {
    const value = node.props?.[prop]
    if (value === undefined) return
    const holder = element('span', classes, into.children, into)
    const text: RenderedText = { kind: 'text', value: resolve(value, scope), ref, choices, parent: holder, order: count(state) }
    holder.children.push(text)
    state.texts.push(text)
  }
  // The instance's own classes on its outermost element (a tab's on its tab, a menu item's on its list item).
  const wrapper = element(node.component === 'shade:navigation' ? 'nav' : 'div', node.component === 'shade:tab' ? [] : own, out, parent, {
    ...(node.component === 'shade:navigation' ? foldOf(node.props?.foldAt) : {}),
    ...(node.parts ? { parts: node.parts } : {})
  })
  // Its labels, then what it holds in the part that holds it: as the renderer writes them (`@shadestack/render`'s widgets).
  let holds: RenderedElement = wrapper
  switch (node.component) {
    case 'shade:tab':
      label('label', [...partsOf('tab'), ...own], element('div', partsOf('list'), wrapper.children, wrapper))
      holds = element('div', partsOf('panel'), wrapper.children, wrapper)
      break
    case 'shade:menu-item':
      label('label', partsOf('item'), wrapper)
      break
    case 'shade:menu':
      label('label', partsOf('button'), wrapper)
      // Its items stand in its list, and read the menu's `item` part from it.
      holds = element('div', partsOf('list'), wrapper.children, wrapper, node.parts ? { parts: node.parts } : {})
      break
    case 'shade:navigation':
      label('toggleLabel', partsOf('toggle'), wrapper)
      holds = element('div', [...partsOf('nav'), ...partsOf('content')], wrapper.children, wrapper)
      break
    case 'shade:disclosure':
      label('summary', partsOf('summary'), wrapper)
      holds = element('div', partsOf('content'), wrapper.children, wrapper)
      break
    case 'shade:dialog': {
      label('label', partsOf('button'), wrapper)
      const dialog = element('div', partsOf('dialog'), wrapper.children, wrapper)
      label('title', partsOf('title'), dialog)
      label('closeLabel', partsOf('close'), dialog)
      holds = element('div', partsOf('body'), dialog.children, dialog)
      break
    }
    case 'shade:mode-switch':
      label('light', partsOf('button'), wrapper)
      label('dark', partsOf('button'), wrapper)
      break
    case 'shade:pause-motion':
      label('label', partsOf('button'), wrapper)
      break
  }
  for (const slot of Object.keys(widget.slots)) push(state, node.slots?.[slot] ?? [], { scope, out: holds.children, parent: holds, choices, root: null, depth: depth + 1 })
}

/** The class ids of a list, as the renderer writes them (others are dropped). */
const classIds = (classes: readonly string[] | undefined): string[] => (classes ?? []).filter(name => ClassId.safeParse(name).success)

/** The variant an instance uses: undefined for none, null for one the library doesn't describe. */
function variantOf(entry: LoadedComponent, name: string | undefined) {
  if (name === undefined) return undefined
  return entry.variants && Object.hasOwn(entry.variants, name) ? entry.variants[name] : null
}

/** What a binding inside the instance's component reads: its properties and slots, as written in the scope around. */
function instanceScope(node: ComponentNode, scope: Scope, entry: LoadedComponent, variant: ReturnType<typeof variantOf>): Scope {
  const instances = [...scope.owner.instances, { treeId: scope.owner.treeId, nodeId: node.id, component: node.component }]
  return {
    owner: { treeId: entry.treeId ?? node.component, component: node.component, instances },
    props: new Map(Object.entries(node.props ?? {}).map(([name, value]) => [name, { value, scope }])),
    defaults: { ...entry.defaults, ...variant?.props },
    slots: new Map(Object.entries(node.slots ?? {}).map(([name, list]) => [name, { nodes: list, scope }])),
    chain: [...scope.chain, node.component]
  }
}

/** The instance's classes go on the component's top elements, with those of an instance this one stands at the top of. */
function instanceStyle(node: ComponentNode, scope: Scope, variant: ReturnType<typeof variantOf>, root: RootStyle | null): RootStyle {
  return {
    classes: [...variant?.classes ?? [], ...node.classes ?? [], ...root?.classes ?? []],
    local: [[scope.owner.treeId, node.id], ...root?.local ?? []]
  }
}

function expandInstance(state: Expansion, task: Task, node: ComponentNode): void {
  const { scope, out, parent, choices, root, depth } = task
  const ref = location(scope, node.id)
  const anchor = { ref, order: state.order }
  const entry = state.component(node.component)
  if (!entry) {
    state.reporter.add('component-missing', anchor, `There is no component "${node.component}" in the library, so the checker can't see what this instance renders`)
    return
  }
  if (scope.chain.includes(node.component)) {
    state.reporter.add('component-cycle', anchor, `Component "${node.component}" contains itself (${[...scope.chain, node.component].join(' → ')}), so it can't be rendered`)
    return
  }
  if (scope.chain.length >= state.maxComponents) throw new TooLarge(`Components are nested more than ${state.maxComponents} deep here: use fewer components inside components`)
  if (entry.tree === null) return // its tree couldn't be read: reported once, where it was read
  // A code component, variants and all, is its frontend's: the checker can't see into it (decision 0012: the
  // website's blocks, whose variants their renderers draw).
  if (!entry.tree) {
    const opaque: RenderedOpaque = { kind: 'opaque', what: 'code-component', ref, choices, parent, order: count(state) }
    out.push(opaque)
    state.reporter.add('code-component-unchecked', opaque, `"${node.component}" is a code component, reviewed in its frontend's repository: the checker can't see into it, so check its headings, names and contrast there`)
    return
  }
  // A variant (editor plan C5) adds its classes to the component's top elements and its property defaults; the
  // instance's own, or the component's default one. One the library doesn't describe is refused, never checked
  // as the plain component.
  const variantName = node.variant ?? entry.defaultVariant
  const variant = variantOf(entry, variantName)
  if (variant === null) {
    state.reporter.add('component-variant', anchor, `This instance uses the variant ${quote(variantName!)} of "${node.component}", which the library doesn't describe, so the checker can't check what it renders`)
    return
  }
  push(state, entry.tree.nodes, { scope: instanceScope(node, scope, entry, variant), out, parent, choices, root: instanceStyle(node, scope, variant, root), depth: depth + 1 })
}

function expandComponent(state: Expansion, task: Task, node: ComponentNode): void {
  if (isWidgetName(node.component)) expandWidget(state, task, node)
  else expandInstance(state, task, node)
}

/** Reads one task: renders its node and stacks the tasks for what is inside it. */
function expandNode(state: Expansion, task: Task): void {
  const { node } = task
  switch (node.type) {
    case 'element': return expandElement(state, task, node)
    case 'text': return expandText(state, task, node)
    case 'if': return expandIf(state, task, node)
    case 'each': return expandEach(state, task, node)
    case 'island': return expandIsland(state, task, node)
    case 'slot': return expandSlot(state, task, node)
    case 'embed': return expandEmbed(state, task, node)
    case 'component': return expandComponent(state, task, node)
  }
}

/** A navigation's `foldAt` when it is a literal text (the editor and the AI set it so); nothing otherwise. */
function foldOf(value: unknown): { foldAt?: string } {
  const literal = value as { kind?: unknown, value?: unknown } | undefined
  return literal?.kind === 'literal' && typeof literal.value === 'string' && literal.value ? { foldAt: literal.value } : {}
}

/**
 * Expands the parts into the rendered page. Problems that stop part of the expansion (a missing component, one that
 * contains itself, an embed it can't see into) go to `reporter`; past a limit it reports `too-large` and gives null.
 */
export function renderPage(input: RenderInput, reporter: Reporter): RenderedPage | null {
  const state: Expansion = {
    reporter,
    maxNodes: input.maxRenderedNodes ?? DEFAULT_LIMITS.maxRenderedNodes,
    maxComponents: input.maxComponentDepth ?? DEFAULT_LIMITS.maxComponentDepth,
    component: input.component,
    nodes: [],
    elements: [],
    texts: [],
    ids: new Map(),
    stack: [],
    order: 0,
    keys: 0
  }
  const maxSteps = state.maxNodes * WORK_PER_NODE
  let steps = 0

  try {
    seedParts(state, input.parts)
    while (state.stack.length) {
      const task = state.stack.pop()!
      if (++steps > maxSteps) throw new TooLarge(`The page takes more than ${maxSteps} steps to expand, every component, slot and branch counted: split it, or use fewer nested components`)
      if (task.depth > MAX_RENDERED_DEPTH) throw new TooLarge(`The rendered page is nested more than ${MAX_RENDERED_DEPTH} levels deep, components counted`)
      expandNode(state, task)
    }
  } catch (error) {
    if (!(error instanceof TooLarge)) throw error
    reporter.add('too-large', null, error.message)
    return null
  }
  return { nodes: state.nodes, elements: state.elements, texts: state.texts, ids: state.ids }
}
