import { LINK_SCHEMES } from '@shadestack/expressions'
import { KEY } from '@shadestack/styles'
import { ClassId, LinkLiteral, placeInside, type ComponentNode, type Place, type TreeNode } from '@shadestack/tree'
import { highlightCode } from './code.ts'
import { iconSvg } from './icons.ts'
import { resolveProps } from './resolve-component.ts'
import type { LiveValue, TemplateNode } from './resolved.ts'
import type { Ctx, Resolver } from './resolver.ts'
import { codeMarkup, DIALOG_LEVELS, dialogMarkup, disclosureMarkup, EMBED_RATIOS, embedMarkup, embedOrigin, menuMarkup, modeSwitchMarkup, navigationMarkup, pauseMotionMarkup, skipLinkMarkup, tabsMarkup, WIDGETS, yearMarkup, type PartClasses, type RenderWords, type WidgetName, type WidgetPart } from './widgets.ts'

/** A text property as nodes: a widget's label. */
function labelNodes(r: Resolver, value: unknown, live: LiveValue | undefined): TemplateNode[] {
  if (live) return [{ kind: 'live-text', value: live }]
  if (typeof value !== 'string' || !value) return []
  r.spendText(value)
  return [{ kind: 'text', text: value }]
}

/** The place inside a widget's own elements (`details` then `div`), for its slots' content. */
const insideTags = (place: Place, tags: readonly string[]): Place =>
  tags.reduce((at, tag) => placeInside(at, { id: 'widget', type: 'element', tag } as TreeNode, 'children'), place)

/** A slot's content stands inside the widget's own elements (a `div` in a `details`, in a `dialog`, a tab's panel). */
const SLOT_TAGS: Record<string, readonly string[]> = { 'shade:disclosure': ['details', 'div'], 'shade:accordion': ['div'], 'shade:dialog': ['dialog', 'div'], 'shade:tab': ['div'], 'shade:navigation': ['nav', 'div'] }

/** The widgets that are given an id of the page's: they can't stand in a part that repeats or changes in the browser. */
const NEEDS_ID: ReadonlySet<string> = new Set(['shade:dialog', 'shade:tabs', 'shade:menu', 'shade:navigation'])

/** The widgets whose properties may change in the browser: the rest are fixed when they render. */
const LIVE_PROPS: ReadonlySet<string> = new Set(['shade:disclosure', 'shade:dialog', 'shade:tab', 'shade:menu-item', 'shade:skip-link'])

/** The widgets that report fixed properties themselves, in words that name the widget: the general check leaves them out. */
const REPORTS_OWN_LIVE_PROPS: ReadonlySet<string> = new Set(['shade:navigation', 'shade:icon', 'shade:code', 'shade:embed'])

/** What one widget's resolver is given: the widget's node, its properties and the closures every widget uses. */
interface WidgetCall {
  r: Resolver
  node: ComponentNode
  ctx: Ctx
  name: WidgetName
  values: Record<string, unknown>
  live: Record<string, LiveValue>
  /** The edit-mode markers of the node. */
  nodeMarks: ReturnType<Resolver['marks']>
  /** The instance's classes for the widget's named parts. */
  parts: PartClasses
  /** A slot's content, resolved inside the widget's own elements. */
  slot: (slotName: string, inner?: Partial<Ctx>) => TemplateNode[]
  /** A text property as nodes: its live value, its text or nothing. */
  label: (prop: string) => TemplateNode[]
  /**
   * The editor's text, else the word the widget says of its own: the site data's (`input.words`, in the page's
   * language). Null when neither is there.
   */
  given: (value: unknown, word: (all: RenderWords) => string) => string | null
  /** The rendering core chooses no words itself: the widget is not rendered, with an issue that says why. */
  noWords: () => TemplateNode[]
}

type WidgetResolver = (call: WidgetCall) => TemplateNode[]

/** Reports a problem of the widget's, at its node, with no place of its own. */
const refuse = ({ r, ctx, node }: WidgetCall, reason: string): void => r.report(ctx, node.id, { code: 'widget', reason })

/** Never in a client island, whose view the browser renders. */
function refusedInClient(call: WidgetCall, reason: string): boolean {
  if (call.ctx.island?.render !== 'client') return false
  refuse(call, reason)
  return true
}

/** Properties that are fixed when the widget renders can't be given a value that changes in the browser. */
function reportLiveProps(call: WidgetCall, reason: string): void {
  if (Object.keys(call.live).length) refuse(call, reason)
}

function resolveDisclosure(call: WidgetCall): TemplateNode[] {
  const { r, ctx, node, values, live, nodeMarks, slot, label } = call
  if (live.open) r.report(ctx, node.id, { code: 'widget', place: 'props.open', reason: 'Whether a disclosure starts open is fixed when it renders' })
  return [disclosureMarkup(nodeMarks, label('summary'), slot('content'), values.open === true, ctx.accordion, call.parts)]
}

function resolveAccordion({ r, values, nodeMarks, slot }: WidgetCall): TemplateNode[] {
  return [{ kind: 'element', tag: 'div', attributes: { class: 'shade-accordion', ...nodeMarks }, children: slot('items', values.exclusive === true ? { accordion: r.nextId() } : {}) }]
}

function resolveDialog(call: WidgetCall): TemplateNode[] {
  const { r, values, live, nodeMarks, slot, label, given, noWords } = call
  const close = live.closeLabel ? null : given(values.closeLabel, all => all.close)
  if (!live.closeLabel && close === null) return noWords()
  const closeLabel = live.closeLabel ? label('closeLabel') : labelNodes(r, close, undefined)
  // The heading's level names a tag: only one of the levels the widget declares, whatever a binding gave.
  const level = typeof values.level === 'string' && DIALOG_LEVELS.includes(values.level) ? values.level : '2'
  return [dialogMarkup(r.nextId(), nodeMarks, label('label'), label('title'), closeLabel, level, slot('content'), call.parts)]
}

/** A condition or a repeat that holds nothing: its parts were refused (and reported) where they stand. */
function holdsNothing(node: TemplateNode): boolean {
  if (node.kind === 'if') return [...node.then, ...node.else].every(holdsNothing)
  if (node.kind === 'each') return [...node.children, ...node.empty].every(holdsNothing)
  return false
}

/** What a tabs or a menu gathers from its slot: its own parts, with a report of anything else it was given. */
function ownParts(call: WidgetCall, slotName: 'tabs' | 'items', want: WidgetPart['widget']): WidgetPart[] {
  const parts: WidgetPart[] = []
  const rest = call.slot(slotName, { collect: parts })
  if (!rest.every(holdsNothing)) refuse(call, `${call.name} holds only its ${slotName}`)
  return parts.filter(part => part.widget === want)
}

function resolveTabs(call: WidgetCall): TemplateNode[] {
  const { r, values, nodeMarks } = call
  const own = ownParts(call, 'tabs', 'shade:tab')
  if (!own.length) return []
  const id = r.nextId()
  const name = typeof values.label === 'string' && values.label ? values.label : undefined
  if (name) r.spendText(name)
  return [tabsMarkup(id, nodeMarks, name, own, call.parts)]
}

function resolveMenu(call: WidgetCall): TemplateNode[] {
  const { r, ctx, node, values } = call
  const own = ownParts(call, 'items', 'shade:menu-item')
  if (!own.length) return []
  // Its icon, the icon set's own SVG, decorative before the label, which names the button. Fixed when it renders.
  const iconName = typeof values.icon === 'string' && values.icon ? values.icon : null
  const svg = iconName === null ? null : iconSvg(iconName)
  if (iconName !== null && !svg) r.report(ctx, node.id, { code: 'widget', place: 'props.icon', reason: `There is no icon "${iconName.slice(0, 64)}"` })
  const icon: TemplateNode[] = svg ? [{ kind: 'icon', name: iconName!, svg, attributes: {} }, { kind: 'text', text: ' ' }] : []
  return [menuMarkup(r.nextId(), call.nodeMarks, [...icon, ...call.label('label')], own, call.parts)]
}

function resolveNavigation(call: WidgetCall): TemplateNode[] {
  const { r, values, nodeMarks, slot, given, noWords } = call
  // Its name and its button's words are fixed when it renders: a landmark's name, read before the page is.
  reportLiveProps(call, 'A navigation\'s properties are fixed when it renders')
  const navLabel = given(values.label, all => all.navigation)
  const toggle = given(values.toggleLabel, all => all.menu)
  if (navLabel === null || toggle === null) return noWords()
  r.spendText(navLabel)
  r.spendText(toggle)
  // A breakpoint's id, as the site's styles name it: the compiled styles fold it there (`navigationFoldCss`).
  const foldAt = typeof values.foldAt === 'string' && values.foldAt ? values.foldAt : undefined
  const folds = foldAt !== undefined && KEY.test(foldAt)
  if (foldAt !== undefined && !folds) r.report(call.ctx, call.node.id, { code: 'widget', place: 'props.foldAt', reason: 'A navigation folds at a breakpoint of the site\'s styles, named by its id' })
  return [navigationMarkup(r.nextId(), nodeMarks, navLabel, [{ kind: 'text', text: toggle }], slot('items'), folds ? foldAt : undefined, call.parts)]
}

function resolveIcon(call: WidgetCall): TemplateNode[] {
  const { r, ctx, node, values, nodeMarks } = call
  // The icon set's SVG, written on the server, in a client island's template too: its name is fixed when it renders.
  reportLiveProps(call, 'An icon\'s properties are fixed when it renders')
  const iconName = typeof values.name === 'string' ? values.name : ''
  const svg = iconSvg(iconName, typeof values.label === 'string' && values.label ? values.label : undefined)
  if (!svg) {
    r.report(ctx, node.id, { code: 'widget', place: 'props.name', reason: `There is no icon "${iconName.slice(0, 64)}"` })
    return []
  }
  r.spendText(svg)
  return [{ kind: 'icon', name: iconName, svg, attributes: nodeMarks }]
}

function resolveYear(call: WidgetCall): TemplateNode[] {
  const { r, nodeMarks } = call
  // Written on the server in the site's time zone; the visitor's browser sets its own (`shade-year`). Never in a
  // client island, whose view is rendered in the browser.
  if (refusedInClient(call, 'A year can\'t stand in an interactive part')) return []
  const year = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: r.input.timeZone ?? 'UTC' }).format(r.input.now ?? new Date())
  r.spendText(year)
  return [yearMarkup(nodeMarks, year)]
}

function resolveModeSwitch(call: WidgetCall): TemplateNode[] {
  const { r, values, nodeMarks, given, noWords } = call
  // Its words are fixed when it renders; never in a client island, whose view the browser renders.
  if (refusedInClient(call, 'A mode switch can\'t stand in an interactive part')) return []
  const label = given(values.label, all => all.colourMode)
  const light = given(values.light, all => all.light)
  const dark = given(values.dark, all => all.dark)
  if (label === null || light === null || dark === null) return noWords()
  // Each mode's icon, the icon set's own SVG, decorative: the word names the mode.
  const icon = (name: string): TemplateNode[] => [{ kind: 'icon', name, svg: iconSvg(name)!, attributes: {} }, { kind: 'text', text: ' ' }]
  for (const text of [label, light, dark]) r.spendText(text)
  return [modeSwitchMarkup(nodeMarks, label, [...icon('sun'), { kind: 'text', text: light }], [...icon('moon'), { kind: 'text', text: dark }], call.parts)]
}

function resolveCode(call: WidgetCall): TemplateNode[] {
  const { r, values, nodeMarks } = call
  // Highlighted on the server: never in a client island, whose view the browser renders (no tokenizer goes there).
  if (refusedInClient(call, 'A code sample can\'t stand in an interactive part')) return []
  reportLiveProps(call, 'A code sample\'s properties are fixed when it renders')
  const code = typeof values.code === 'string' ? values.code : ''
  const language = typeof values.language === 'string' ? values.language : 'plain'
  r.spendText(code)
  return [codeMarkup(nodeMarks, language, highlightCode(code, language))]
}

/** An embed's consent category, address and title, as checked against the site's consent categories; null once reported. */
function embedSource(call: WidgetCall): { key: string, url: string, origin: string, title: string, category: NonNullable<Resolver['input']['consent']>[number] } | null {
  const { r, ctx, node, values } = call
  const key = typeof values.category === 'string' ? values.category : ''
  const category = (r.input.consent ?? []).find(candidate => candidate.key === key)
  if (!category) {
    r.report(ctx, node.id, { code: 'widget', place: 'props.category', reason: `There is no consent category "${key.slice(0, 64)}" of a plugin that is on` })
    return null
  }
  const url = typeof values.url === 'string' ? values.url.trim() : ''
  const origin = embedOrigin(url, category.hosts)
  if (!origin) {
    r.report(ctx, node.id, { code: 'widget', place: 'props.url', reason: `An embed of ${key} loads from one of its hosts: ${category.hosts.join(', ')}` })
    return null
  }
  const title = typeof values.title === 'string' ? values.title : ''
  if (!title) {
    r.report(ctx, node.id, { code: 'widget', place: 'props.title', reason: 'An embed needs a title: its frame is named by it' })
    return null
  }
  return { key, url, origin, title, category }
}

function resolveEmbed(call: WidgetCall): TemplateNode[] {
  const { r, values, nodeMarks, noWords } = call
  // An outside frame behind the visitor's consent (decision 0017 point 6): its category's, from one of its hosts,
  // fixed when it renders; never in a client island, whose view the browser renders.
  if (refusedInClient(call, 'An embed can\'t stand in an interactive part')) return []
  reportLiveProps(call, 'An embed\'s properties are fixed when it renders')
  const source = embedSource(call)
  if (!source) return []
  const { key, url, origin, title, category } = source
  const ratio = typeof values.ratio === 'string' && EMBED_RATIOS.includes(values.ratio) ? values.ratio : '16:9'
  const privacyUrl = category.privacyUrl ?? null
  const words = r.input.words
  if (!words) return noWords()
  for (const value of [url, title, category.label]) r.spendText(value)
  return [embedMarkup(nodeMarks, { category: key, url, host: new URL(origin).host, title, ratio, label: category.label, privacyUrl }, words.embed)]
}

function resolvePauseMotion(call: WidgetCall): TemplateNode[] {
  const { r, values, nodeMarks, given, noWords } = call
  // As the mode switch: its words fixed when it renders, never in a client island.
  if (refusedInClient(call, 'A pause control can\'t stand in an interactive part')) return []
  const pause = given(values.label, all => all.pauseMotion)
  if (pause === null) return noWords()
  r.spendText(pause)
  return [pauseMotionMarkup(nodeMarks, [{ kind: 'text', text: pause }], call.parts)]
}

function resolveSkipLink(call: WidgetCall): TemplateNode[] {
  const { r, ctx, node, values, live, nodeMarks, label, given, noWords } = call
  // To the page's main content: an id the editor gave it (`main` by default), never a URL.
  const target = typeof values.target === 'string' && values.target ? values.target : 'main'
  if (!/^[A-Za-z][\w-]{0,63}$/.test(target)) {
    r.report(ctx, node.id, { code: 'widget', place: 'props.target', reason: 'A skip link goes to an id on the page' })
    return []
  }
  const skip = live.label ? null : given(values.label, all => all.skipLink)
  if (!live.label && skip === null) return noWords()
  const text = live.label ? label('label') : labelNodes(r, skip, undefined)
  return [skipLinkMarkup(nodeMarks, target, text)]
}

/** A menu item's link as an address the allow-list lets through; null when it can't be resolved or isn't allowed. */
function menuItemLink({ r }: WidgetCall, value: unknown): { href: string, newTab: boolean } | null {
  const link = LinkLiteral.safeParse(value)
  if (!link.success) return null
  let href: string | null
  try {
    const address = link.data.kind === 'url' ? link.data.url : r.input.links?.(link.data)
    href = address === undefined ? null : r.runtime.url(address, LINK_SCHEMES)
  } catch {
    href = null
  }
  return href ? { href, newTab: link.data.newTab === true } : null
}

/** A language code, as `attributes.ts` takes one for lang and hreflang. */
const LANGUAGE_CODE = /^[a-z]{2,3}(-[A-Z]{2})?$/

/** A tab or a menu item: handed to the tabs or menu around it, which writes it. */
function resolvePart(call: WidgetCall): TemplateNode[] {
  const { r, ctx, node, name, values, nodeMarks, slot, label } = call
  if (!ctx.collect) {
    refuse(call, `${name} stands only in ${name === 'shade:tab' ? 'shade:tabs' : 'shade:menu'}`)
    return []
  }
  if (ctx.inLive) {
    refuse(call, `${name} can't stand in a part that repeats or changes in the browser`)
    return []
  }
  const part: WidgetPart = { widget: name === 'shade:tab' ? 'shade:tab' : 'shade:menu-item', nodeId: node.id, marks: nodeMarks, label: label('label'), content: name === 'shade:tab' ? slot('content') : [] }
  if (name === 'shade:menu-item') {
    const link = menuItemLink(call, values.link)
    if (!link) {
      r.report(ctx, node.id, { code: 'widget', place: 'props.link', reason: 'A menu item needs a link that is allowed' })
      return []
    }
    part.href = link.href
    part.newTab = link.newTab
    // The link's language, as an element's lang and hreflang take it: a language code, else left out, with an issue.
    if (typeof values.language === 'string' && values.language) {
      if (LANGUAGE_CODE.test(values.language)) part.language = values.language
      else r.report(ctx, node.id, { code: 'widget', place: 'props.language', reason: 'A menu item\'s language is a language code, such as nl or en' })
    }
    if (values.current === true) part.current = true
  }
  ctx.collect.push(part)
  return []
}

const WIDGET_RESOLVERS: Record<WidgetName, WidgetResolver> = {
  'shade:disclosure': resolveDisclosure,
  'shade:accordion': resolveAccordion,
  'shade:dialog': resolveDialog,
  'shade:tabs': resolveTabs,
  'shade:menu': resolveMenu,
  'shade:navigation': resolveNavigation,
  'shade:icon': resolveIcon,
  'shade:year': resolveYear,
  'shade:mode-switch': resolveModeSwitch,
  'shade:code': resolveCode,
  'shade:embed': resolveEmbed,
  'shade:pause-motion': resolvePauseMotion,
  'shade:skip-link': resolveSkipLink,
  'shade:tab': resolvePart,
  'shade:menu-item': resolvePart
}

export function resolveWidget(r: Resolver, node: ComponentNode, ctx: Ctx): TemplateNode[] {
  const { input, report, marks, resolveNodes } = r
  const name = node.component as WidgetName
  const ui = Object.hasOwn(WIDGETS, name) ? WIDGETS[name] : undefined
  if (!ui) {
    report(ctx, node.id, { code: 'component', reason: `There is no widget ${node.component}` })
    return []
  }
  const { values, live } = resolveProps(r, node, ui, {}, ctx)
  const slotPlace = insideTags(ctx.place, Object.hasOwn(SLOT_TAGS, name) ? SLOT_TAGS[name]! : [])
  const slot = (slotName: string, inner: Partial<Ctx> = {}) => resolveNodes(node.slots && Object.hasOwn(node.slots, slotName) ? node.slots[slotName]! : [], { ...ctx, accordion: undefined, collect: undefined, place: slotPlace, ...inner })
  const nodeMarks = marks(ctx, node.id)
  if (NEEDS_ID.has(name) && ctx.inLive) {
    report(ctx, node.id, { code: 'widget', reason: `${name} can't stand in a part that repeats or changes in the browser` })
    return []
  }
  if (Object.keys(live).length && !LIVE_PROPS.has(name) && !REPORTS_OWN_LIVE_PROPS.has(name)) {
    report(ctx, node.id, { code: 'widget', reason: `${name}'s properties are fixed when it renders` })
  }
  const words = input.words
  const given = (value: unknown, word: (all: RenderWords) => string): string | null => (typeof value === 'string' && value ? value : words ? word(words) : null)
  const noWords = (): TemplateNode[] => {
    report(ctx, node.id, { code: 'widget', reason: `${name} needs the site data's words` })
    return []
  }
  const label = (prop: string) => labelNodes(r, values[prop], live[prop])
  const own = ownClasses(r, node)
  // A tab's or a menu item's go on its own element, which the widget around it writes.
  const partMarks = own && (name === 'shade:tab' || name === 'shade:menu-item') ? { ...nodeMarks, class: own } : nodeMarks
  const written = WIDGET_RESOLVERS[name]({ r, node, ctx, name, values, live, nodeMarks: partMarks, parts: partClasses(r, node, ui.parts ?? []), slot, label, given, noWords })
  return own && partMarks === nodeMarks ? written.map((root, at) => at === 0 ? withClasses(root, own) : root) : written
}

/** The instance's classes that are class ids (as an element's), counted for the compiled styles; null for none. */
function ownClasses(r: Resolver, node: ComponentNode): string | null {
  const own = (node.classes ?? []).filter(name => ClassId.safeParse(name).success)
  for (const name of own) r.classes.add(name)
  return own.length ? own.join(' ') : null
}

/** The instance's classes for the parts its widget names (as an element's, class ids only), counted for the compiled styles. */
function partClasses(r: Resolver, node: ComponentNode, named: readonly string[]): PartClasses {
  const out: Record<string, string> = {}
  for (const name of named) {
    const own = (node.parts && Object.hasOwn(node.parts, name) ? node.parts[name]! : []).filter(id => ClassId.safeParse(id).success)
    for (const id of own) r.classes.add(id)
    if (own.length) out[name] = own.join(' ')
  }
  return out
}

/** The widget's outermost element with the instance's classes after its own. */
function withClasses(root: TemplateNode, classes: string): TemplateNode {
  if (root.kind !== 'element' && root.kind !== 'icon') return root
  const before = root.attributes.class
  return { ...root, attributes: { ...root.attributes, class: typeof before === 'string' && before ? `${before} ${classes}` : classes } }
}
