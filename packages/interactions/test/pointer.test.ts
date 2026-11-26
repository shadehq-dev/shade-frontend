import { emptyStyleSheet, type RadialGradientValue, type StyleSheet } from '@shadestack/styles'
import { hex } from '@shadestack/styles/testing'
import { SCHEMA_VERSION, type NodeTree, type TreeNode } from '@shadestack/tree'
import { describe, expect, it } from 'vitest'
import type { PointerInteraction, SiteInteractions } from '../src/model.ts'
import { untrackedPointers } from '../src/pointer.ts'
import { el, fadeIn } from './testing/helpers.ts'

const glow: RadialGradientValue = { kind: 'radial-gradient', shape: 'circle', position: 'pointer', rest: { x: 72, y: 34 }, stops: [{ color: hex('#fff') }, { color: hex('#0000') }] }
const fixed: RadialGradientValue = { kind: 'radial-gradient', position: { x: 50, y: 50 }, stops: [{ color: hex('#fff') }, { color: hex('#0000') }] }

/** Styles with a class `lit` whose glow follows the pointer at a breakpoint, a plain class, and local styles. */
function styles(local: StyleSheet['local'] = {}): StyleSheet {
  const sheet = emptyStyleSheet('desktop-first')
  sheet.classes.push(
    { id: 'lit', name: 'Lit', rules: [{ declarations: {} }, { breakpoint: 'mobile', declarations: { 'background-image': { kind: 'list', items: [fixed, glow] } } }] },
    { id: 'plain', name: 'Plain', rules: [{ declarations: { 'background-image': fixed } }] }
  )
  sheet.local = local
  return sheet
}

const tree = (...nodes: TreeNode[]): NodeTree => ({ version: SCHEMA_VERSION, nodes })
const follows = (node: string): PointerInteraction => ({ id: 'light', trigger: { on: 'pointer', node } })
const site = (trees: SiteInteractions['trees']): SiteInteractions => ({ version: 1, trees })
const withClass = (node: TreeNode, ...classes: string[]): TreeNode => ({ ...node, classes } as TreeNode)

describe('untrackedPointers', () => {
  it('takes a centre that follows the pointer on the followed node and inside it', () => {
    const page = tree(el('hero', 'section', {}, [withClass(el('glow', 'div'), 'lit'), el('words', 'p')]))
    expect(untrackedPointers('page-1', page, site({ 'page-1': [follows('hero')] }), styles({ 'page-1': { hero: { rules: [{ declarations: { 'background-image': glow } }] } } }))).toEqual([])
  })

  it('names the nodes whose classes or own styles follow the pointer where nothing follows it', () => {
    const page = tree(el('hero', 'section', {}, [withClass(el('glow', 'div'), 'lit')]), withClass(el('footer', 'footer'), 'plain', 'lit'), el('aside', 'aside'))
    const local = { 'page-1': { aside: { rules: [{ state: 'hover' as const, declarations: { 'background-image': glow } }] } } }
    expect(untrackedPointers('page-1', page, site({ 'page-1': [fadeIn()] }), styles(local))).toEqual([
      { tree: 'page-1', node: 'glow' }, { tree: 'page-1', node: 'footer' }, { tree: 'page-1', node: 'aside' }
    ])
    // Another tree's followed node with the same id doesn't count, nor another tree's local styles.
    expect(untrackedPointers('page-1', tree(el('aside', 'aside')), site({ 'page-2': [follows('aside')] }), styles({ 'page-2': local['page-1'] }))).toEqual([])
    expect(untrackedPointers('page-1', tree(el('aside', 'aside')), site({ 'page-2': [follows('aside')] }), styles(local))).toEqual([{ tree: 'page-1', node: 'aside' }])
  })

  it('follows into a component shown inside a followed node, and the component\'s own followed node', () => {
    const card = { treeId: 'component-card', tree: tree(el('box', 'div', {}, [withClass(el('shine', 'div'), 'lit')])) }
    const components = (name: string) => (name === 'card' ? card : undefined)
    const instance = (id: string): TreeNode => ({ id, type: 'component', component: 'card' })
    const page = tree(el('hero', 'section', {}, [instance('inHero')]), instance('outside'))
    expect(untrackedPointers('page-1', page, site({ 'page-1': [follows('hero')] }), styles(), components)).toEqual([{ tree: 'component-card', node: 'shine' }])
    expect(untrackedPointers('page-1', tree(instance('outside')), site({ 'component-card': [follows('box')] }), styles(), components)).toEqual([])
  })
})
