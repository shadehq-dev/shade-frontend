import { createRuntime, type Runtime } from '@shadestack/expressions/evaluation'
import { describe, expect, it } from 'vitest'
import type { RenderBudget } from '../src/limits.ts'
import { RENDER_LIMITS, RenderLimitError } from '../src/limits.ts'
import type { LiveValue, TemplateElement, TemplateNode } from '../src/resolved.ts'
import { evaluateTemplate, type EvaluateOptions, type Handler, type LiveScope, type TemplateIssue } from '../src/template.ts'
import { ex } from '../src/test-helpers.ts'

// The walk over a template (template.ts) that a client island and a deferred server island evaluate: what it gives, what it
// reports and in which order, and what it spends of the budget.

const runtime = createRuntime({ locale: 'en' })
const live = (formula: string, withValues?: LiveValue['with']): LiveValue => ({ live: ex(formula), ...(withValues ? { with: withValues } : {}) })
const failing = live('1 + \'a\'')

const staticText = (text: string): TemplateNode => ({ kind: 'text', text })
const liveText = (formula: string, rich?: { mode: 'block' | 'inline' | 'text', links: boolean, headings: boolean }): TemplateNode => ({ kind: 'live-text', value: live(formula), ...(rich ? { rich } : {}) })
const element = (tag: string, children: TemplateNode[] = [], extra: Partial<TemplateElement> = {}): TemplateElement => ({ kind: 'element', tag, attributes: {}, children, ...extra })
const when = (condition: LiveValue, then: TemplateNode[], otherwise: TemplateNode[] = []): TemplateNode => ({ kind: 'if', condition, then, else: otherwise })
const each = (source: string, children: TemplateNode[], extra: { key?: string, index?: string, empty?: TemplateNode[] } = {}): TemplateNode => ({
  kind: 'each',
  source: live(source),
  item: 'item',
  ...(extra.index ? { index: extra.index } : {}),
  key: live(extra.key ?? 'item'),
  children,
  empty: extra.empty ?? []
})

function run(template: TemplateNode[], scope: LiveScope = {}, options: Partial<EvaluateOptions> = {}) {
  const issues: TemplateIssue[] = []
  const nodes = evaluateTemplate(template, scope, { runtime, locale: 'en', onIssue: issue => issues.push(issue), ...options })
  return { nodes, issues }
}

const textOf = (text: string) => ({ kind: 'text', text })
const typeIssue = (place: string, path = ''): TemplateIssue => ({ code: 'type', path, place })

describe('evaluateTemplate: texts', () => {
  const paragraph = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }] }
  const rich = { mode: 'block', links: true, headings: true } as const

  const cases: { name: string, template: TemplateNode[], scope: LiveScope, nodes: unknown[], issues: TemplateIssue[] }[] = [
    { name: 'a text and an icon as they are', template: [staticText('a'), { kind: 'icon', name: 'x', svg: '<svg/>', attributes: {} }], scope: {}, nodes: [textOf('a'), { kind: 'icon', name: 'x', svg: '<svg/>', attributes: {} }], issues: [] },
    { name: 'a live text', template: [liveText('state.t')], scope: { state: { t: 'Hello' } }, nodes: [textOf('Hello')], issues: [] },
    { name: 'a text that is null shows nothing, unreported', template: [liveText('state.t')], scope: { state: { t: null } }, nodes: [], issues: [] },
    { name: 'a text that is missing shows nothing, unreported', template: [liveText('state.t')], scope: { state: {} }, nodes: [], issues: [] },
    { name: 'a text that fails shows nothing and is reported', template: [liveText('1 + \'a\'')], scope: {}, nodes: [], issues: [typeIssue('text')] },
    { name: 'a text that is not a string is reported', template: [liveText('state.t')], scope: { state: { t: 3 } }, nodes: [], issues: [typeIssue('text')] },
    { name: 'a rich text where rich text is taken', template: [liveText('state.t', rich)], scope: { state: { t: paragraph } }, nodes: [{ kind: 'element', tag: 'p', attributes: {}, children: [textOf('Hi')] }], issues: [] },
    { name: 'a string where rich text is taken stays a text', template: [liveText('state.t', rich)], scope: { state: { t: 'plain' } }, nodes: [textOf('plain')], issues: [] },
    { name: 'a rich text where none is taken is reported', template: [liveText('state.t')], scope: { state: { t: paragraph } }, nodes: [], issues: [typeIssue('text')] }
  ]
  it.each(cases)('$name', ({ template, scope, nodes, issues }) => {
    expect(run(template, scope)).toEqual({ nodes, issues })
  })

  it('refuses an island in a template, after the nodes before it', () => {
    const island: TemplateNode = { kind: 'client-island', key: 'k', attributes: {}, island: { key: 'k', state: {}, types: {}, template: [], locale: 'en' } }
    expect(run([staticText('a'), island, staticText('b')])).toEqual({ nodes: [textOf('a'), textOf('b')], issues: [{ code: 'structure', path: '', place: 'island' }] })
  })

  it('throws what is not an expression error, instead of reporting it', () => {
    const broken: Runtime = {
      ...runtime,
      path: () => {
        throw new Error('broken')
      }
    }
    expect(() => run([liveText('state.t')], { state: {} }, { runtime: broken })).toThrow('broken')
  })
})

describe('evaluateTemplate: elements', () => {
  const href = { kind: 'url', schemes: ['https'] } as const
  const bound = (name: string, formula: string, spec: TemplateElement['live'] extends (infer A)[] | undefined ? A extends { spec: infer S } ? S : never : never) => ({ name, spec, value: live(formula) })

  it('takes a live attribute over the template\'s own, leaves out `on…` ones and lists what is bound', () => {
    const result = run([element('a', [], {
      attributes: { href: '/own', onclick: 'x()', title: 'T' },
      live: [bound('href', 'state.url', href), bound('onmouseover', 'state.url', href)]
    })], { state: { url: 'https://example.org/' } })
    expect(result).toEqual({ nodes: [{ kind: 'element', tag: 'a', attributes: { title: 'T', href: 'https://example.org/' }, children: [], bound: ['href'] }], issues: [] })
  })

  it('keeps the template\'s attribute where a live one fails or answers nothing, and reports the failure', () => {
    const result = run([element('a', [], {
      attributes: { href: '/own' },
      live: [bound('href', '1 + \'a\'', href), bound('title', 'state.none', { kind: 'text' }), bound('lang', 'state.n', { kind: 'text' })]
    })], { state: { n: 3 } })
    // `title` answered nothing: it is bound (its value is nothing), and the template's own would be left out too.
    expect(result.nodes).toEqual([{ kind: 'element', tag: 'a', attributes: { href: '/own' }, children: [], bound: ['title'] }])
    expect(result.issues).toEqual([typeIssue('attributes.href'), typeIssue('attributes.lang')])
  })

  it('refuses an address off the attribute\'s schemes, reporting it with the attribute', () => {
    const result = run([element('a', [], { live: [bound('href', 'state.url', href)] })], { state: { url: 'javascript:alert(1)' } })
    expect(result.nodes).toEqual([{ kind: 'element', tag: 'a', attributes: {}, children: [] }])
    expect(result.issues.map(issue => issue.place)).toEqual(['attributes.href'])
  })

  it('gives a handler\'s index only where handlers are collected', () => {
    const events = [{ on: 'click' as const, actions: [] }]
    const handlers: Handler[] = []
    const scope = { state: { a: 1 } }
    expect(run([element('b', [], { events }), element('i', [], { events })], scope, { handlers }).nodes).toEqual([
      { kind: 'element', tag: 'b', attributes: { 'data-shade-on': '0' }, children: [] },
      { kind: 'element', tag: 'i', attributes: { 'data-shade-on': '1' }, children: [] }
    ])
    expect(handlers).toEqual([{ events, scope }, { events, scope }])
    expect(run([element('b', [], { events })], scope).nodes).toEqual([{ kind: 'element', tag: 'b', attributes: {}, children: [] }])
  })

  const keyed: { name: string, template: TemplateNode[], expected: (string | undefined)[] }[] = [
    { name: 'its own key', template: [element('b', [], { key: 'own' })], expected: ['own'] },
    { name: 'no key', template: [element('b')], expected: [undefined] },
    { name: 'the loop\'s key over its own', template: [each('state.items', [element('b', [], { key: 'own' })])], expected: ['x', 'y'] },
    { name: 'the loop\'s key through nested elements, only on the first', template: [each('state.items', [element('b', [element('i', [], { key: 'inner' })])])], expected: ['x', 'y'] }
  ]
  it.each(keyed)('keys an element with $name', ({ template, expected }) => {
    const result = run(template, { state: { items: ['x', 'y'] } })
    expect(result.issues).toEqual([])
    expect(result.nodes.map(node => node.kind === 'element' ? node.key : 'none')).toEqual(expected)
  })
})

describe('evaluateTemplate: conditions', () => {
  const branches = [staticText('then')]
  const cases: { name: string, value: unknown, nodes: unknown[], issues: TemplateIssue[] }[] = [
    { name: 'true', value: true, nodes: [textOf('then')], issues: [] },
    { name: 'false', value: false, nodes: [textOf('else')], issues: [] },
    { name: 'null', value: null, nodes: [], issues: [{ code: 'empty', path: '', place: 'if' }] },
    { name: 'not on or off', value: 'yes', nodes: [], issues: [typeIssue('if')] }
  ]
  it.each(cases)('a condition that is $name', ({ value, nodes, issues }) => {
    expect(run([when(live('state.on'), branches, [staticText('else')])], { state: { on: value } })).toEqual({ nodes, issues })
  })

  it('reports a condition that fails and shows neither branch', () => {
    expect(run([when(failing, branches, [staticText('else')])])).toEqual({ nodes: [], issues: [typeIssue('if')] })
  })
})

describe('evaluateTemplate: loops', () => {
  const item = element('li')
  const kept = (nodes: unknown[]) => nodes.map(node => (node as { key?: string }).key)

  it('repeats its children for each item with the item and its index in scope, keyed by the key expression', () => {
    const result = run([each('state.items', [element('li', [liveText('item'), liveText('formatNumber(i)')])], { index: 'i', key: 'item' })], { state: { items: ['a', 'b'] } })
    expect(result.issues).toEqual([])
    expect(kept(result.nodes)).toEqual(['a', 'b'])
    expect(result.nodes.map(node => JSON.stringify(node))).toEqual([
      '{"kind":"element","tag":"li","attributes":{},"children":[{"kind":"text","text":"a"},{"kind":"text","text":"0"}],"key":"a"}',
      '{"kind":"element","tag":"li","attributes":{},"children":[{"kind":"text","text":"b"},{"kind":"text","text":"1"}],"key":"b"}'
    ])
  })

  const cases: { name: string, template: TemplateNode[], scope: LiveScope, keys?: unknown[], count: number, issues: TemplateIssue[] }[] = [
    { name: 'an empty list shows the empty branch, with the loop\'s own key', template: [each('state.items', [item], { empty: [element('p')] })], scope: { state: { items: [] } }, keys: [undefined], count: 1, issues: [] },
    { name: 'nothing shows the empty branch', template: [each('state.items', [item], { empty: [staticText('none')] })], scope: { state: {} }, count: 1, issues: [] },
    { name: 'something that is not a list is reported', template: [each('state.items', [item], { empty: [staticText('none')] })], scope: { state: { items: 'abc' } }, count: 0, issues: [typeIssue('each')] },
    { name: 'a source that fails is reported', template: [each('1 + \'a\'', [item])], scope: {}, count: 0, issues: [typeIssue('each')] },
    { name: 'numbers as keys', template: [each('state.items', [item], { key: 'item' })], scope: { state: { items: [7, 8] } }, keys: ['7', '8'], count: 2, issues: [] },
    { name: 'a key that is not a text or number falls back to the index', template: [each('state.items', [item], { key: 'item' })], scope: { state: { items: [true, false] } }, keys: ['#0', '#1'], count: 2, issues: [] },
    { name: 'a key that fails falls back to the index and is reported at each item', template: [each('state.items', [item], { key: '1 + \'a\'' })], scope: { state: { items: ['a', 'b'] } }, keys: ['#0', '#1'], count: 2, issues: [typeIssue('each.key'), typeIssue('each.key')] },
    { name: 'a repeated key is reported and made unique', template: [each('state.items', [item], { key: 'item' })], scope: { state: { items: ['a', 'a', 'a'] } }, keys: ['a', 'a#1', 'a#2'], count: 3, issues: [{ code: 'data', path: '', place: 'each.key' }, { code: 'data', path: '', place: 'each.key' }] },
    { name: 'a key that repeats an earlier fallback', template: [each('state.items', [item], { key: 'item' })], scope: { state: { items: ['a', 'a#1', 'a'] } }, keys: ['a', 'a#1', 'a#2'], count: 3, issues: [{ code: 'data', path: '', place: 'each.key' }] }
  ]
  it.each(cases)('a loop over $name', ({ template, scope, keys, count, issues }) => {
    const result = run(template, scope)
    expect(result.nodes).toHaveLength(count)
    if (keys) expect(kept(result.nodes)).toEqual(keys)
    expect(result.issues).toEqual(issues)
  })

  it('refuses a list past the limit, reporting it and showing nothing of it', () => {
    const items = Array.from({ length: RENDER_LIMITS.items + 1 }, (_, index) => index)
    const budget: RenderBudget = { nodes: 10, text: 10 }
    expect(run([each('state.items', [item], { empty: [staticText('none')] })], { state: { items } }, { budget })).toEqual({ nodes: [], issues: [{ code: 'range', path: '', place: 'each' }] })
    // Only the loop's own node is spent.
    expect(budget).toEqual({ nodes: 9, text: 10 })
  })

  it('goes over a list at the limit', () => {
    const items = Array.from({ length: RENDER_LIMITS.items }, (_, index) => index)
    const result = run([each('state.items', [element('li')], { key: 'item' })], { state: { items } })
    expect(result.nodes).toHaveLength(RENDER_LIMITS.items)
    expect(result.issues).toEqual([])
  })

  it('keeps a loop\'s key in front of the keys of loops inside it', () => {
    const inner = each('item', [element('i')], { key: 'item' })
    const result = run([each('state.rows', [inner], { key: 'length(item)' })], { state: { rows: [[1, 2], [3]] } })
    expect(result.issues).toEqual([])
    expect(kept(result.nodes)).toEqual(['2/1', '2/2', '1/3'])
  })
})

describe('evaluateTemplate: scopes', () => {
  const read = element('p', [liveText('props.title'), liveText('state.name')])
  const text = (nodes: unknown[]) => JSON.stringify(nodes)

  it('gives a component\'s live properties to what is inside, merged over the scope', () => {
    const result = run([{ kind: 'scope', props: { title: live('state.name') }, children: [read] }], { state: { name: 'N' } })
    expect(result.issues).toEqual([])
    expect(text(result.nodes)).toContain('"text":"N"},{"kind":"text","text":"N"')
  })

  it('gives a property that fails as nothing, and reports it with its name', () => {
    const result = run([{ kind: 'scope', props: { title: failing, other: live('state.name') }, children: [read] }], { state: { name: 'N' } })
    expect(result.issues).toEqual([typeIssue('props.title')])
    expect(result.nodes).toEqual([{ kind: 'element', tag: 'p', attributes: {}, children: [textOf('N')] }])
  })

  it('goes back to a scope it captured, and to an empty one where none was', () => {
    const outer = { state: { name: 'outer' } }
    const template: TemplateNode[] = [
      { kind: 'scope', capture: 1, children: [{ kind: 'scope', props: { title: live('\'inside\'') }, children: [{ kind: 'scope', restore: 1, children: [read] }] }] },
      { kind: 'scope', restore: 2, children: [read] }
    ]
    const result = run(template, outer)
    // A restored scope has the captured names and no properties of the instance; an unknown capture has nothing at all.
    expect(result.nodes).toEqual([
      { kind: 'element', tag: 'p', attributes: {}, children: [textOf('outer')] },
      { kind: 'element', tag: 'p', attributes: {}, children: [] }
    ])
    // The names that are not there are reported where they are read: `props` twice, `state` in the empty scope.
    expect(result.issues).toEqual([{ code: 'unknown-name', path: '', place: 'text' }, { code: 'unknown-name', path: '', place: 'text' }, { code: 'unknown-name', path: '', place: 'text' }])
  })

  it('merges `with` names under the scope\'s own, and props field by field', () => {
    const template: TemplateNode[] = [{
      kind: 'scope',
      props: { box: live('state.box', { props: { ignored: 1 } }) },
      children: [element('p', [liveText('props.box.a'), liveText('props.box.b')])]
    }]
    const result = run(template, { state: { box: { a: 'A', b: 'B' } } })
    expect(result).toEqual({ nodes: [{ kind: 'element', tag: 'p', attributes: {}, children: [textOf('A'), textOf('B')] }], issues: [] })
  })
})

describe('evaluateTemplate: the budget', () => {
  const rich = { mode: 'block', links: true, headings: true } as const
  const paragraph = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }] }

  it('spends a node for each one walked, and the characters of texts and attribute values, in the budget it is given', () => {
    const budget: RenderBudget = { nodes: 100, text: 100 }
    run([staticText('ab'), element('a', [staticText('e')], { attributes: { title: 'cd', hidden: true } })], {}, { budget })
    expect(budget).toEqual({ nodes: 97, text: 100 - 2 - 2 - 1 })
  })

  it('spends the nodes and texts of rich text as it makes them', () => {
    const budget: RenderBudget = { nodes: 100, text: 100 }
    run([liveText('state.t', rich)], { state: { t: paragraph } }, { budget })
    // The live text, the paragraph and its text; the text's characters.
    expect(budget).toEqual({ nodes: 97, text: 98 })
  })

  it('spends the characters of a live text that is a string', () => {
    const budget: RenderBudget = { nodes: 100, text: 100 }
    run([liveText('state.t')], { state: { t: 'abc' } }, { budget })
    expect(budget).toEqual({ nodes: 99, text: 97 })
  })

  const refused: { name: string, template: TemplateNode[], scope?: LiveScope, budget: RenderBudget, message: RegExp }[] = [
    { name: 'a node past the nodes', template: [staticText('a'), staticText('b')], budget: { nodes: 1, text: 100 }, message: /more than 20000 nodes/ },
    { name: 'a text past the characters', template: [staticText('abc')], budget: { nodes: 10, text: 2 }, message: /more than 2000000 characters of text/ },
    { name: 'the attributes of an element past the characters', template: [element('a', [], { attributes: { title: 'abc' } })], budget: { nodes: 10, text: 2 }, message: /characters of text/ },
    { name: 'a live text past the characters', template: [liveText('state.t')], scope: { state: { t: 'abc' } }, budget: { nodes: 10, text: 2 }, message: /characters of text/ },
    { name: 'an icon past the characters', template: [{ kind: 'icon', name: 'x', svg: '<svg/>', attributes: {} }], budget: { nodes: 10, text: 2 }, message: /characters of text/ },
    { name: 'rich text past the nodes', template: [liveText('state.t', rich)], scope: { state: { t: paragraph } }, budget: { nodes: 2, text: 100 }, message: /more than 20000 nodes/ },
    { name: 'rich text past the characters', template: [liveText('state.t', rich)], scope: { state: { t: paragraph } }, budget: { nodes: 10, text: 1 }, message: /characters of text/ },
    { name: 'a loop\'s items past the nodes', template: [each('state.items', [element('li')])], scope: { state: { items: [1, 2, 3] } }, budget: { nodes: 3, text: 100 }, message: /more than 20000 nodes/ }
  ]
  it.each(refused)('throws for $name, naming the page when the budget is shared', ({ template, scope, budget, message }) => {
    expect(() => run(template, scope, { budget })).toThrow(RenderLimitError)
    expect(() => run(template, scope, { budget: { ...budget } })).toThrow(/^The page with its islands' first views gives/)
    expect(() => run(template, scope, { budget: { ...budget } })).toThrow(message)
  })

  it('names the template when it has a budget of its own', () => {
    const template = Array.from({ length: RENDER_LIMITS.nodes + 1 }, () => staticText(''))
    expect(() => run(template)).toThrow(/^A template gives more than 20000 nodes/)
  })

  it('spends a node before the text of the same node, so the nodes are the first to run out', () => {
    expect(() => run([staticText('abc')], {}, { budget: { nodes: 0, text: 0 } })).toThrow(/more than 20000 nodes/)
  })

  it('stops at the first failure past the budget instead of reporting the ones after it', () => {
    const issues: TemplateIssue[] = []
    expect(() => run([liveText('1 + \'a\''), staticText('a'), liveText('1 + \'a\'')], {}, { budget: { nodes: 1, text: 10 }, onIssue: issue => issues.push(issue) })).toThrow(RenderLimitError)
    expect(issues).toEqual([typeIssue('text')])
  })
})
