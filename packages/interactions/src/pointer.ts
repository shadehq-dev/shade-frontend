import type { StyleRule, StyleSheet, StyleValue } from '@shadestack/styles'
import { childLists, type NodeTree, type TreeNode } from '@shadestack/tree'
import { followsPointer, type SiteInteractions } from './model.ts'

/*
 * Where a radial gradient's centre that follows the pointer (`position: 'pointer'`, `@shadestack/styles`) may be: on a
 * node an interaction follows the pointer over (`{ on: 'pointer' }`), or inside one, where the runtime's properties
 * reach it. Elsewhere it never moves, so publishing refuses it (the website plugin's publish check): a design that
 * means to follow the pointer and can't is a mistake to show, not a light that quietly stays put.
 */

/** A node whose styles have a centre that follows the pointer, outside every node the pointer is followed over. */
export interface UntrackedPointer {
  tree: string
  node: string
}

/** Whether a value, or one of its list's items, is a radial gradient whose centre follows the pointer. */
function followsInValue(value: StyleValue): boolean {
  if (value.kind === 'list') return value.items.some(followsInValue)
  return value.kind === 'radial-gradient' && value.position === 'pointer'
}

/** Whether rules have a centre that follows the pointer, at any breakpoint, state or condition. */
export function rulesFollowPointer(rules: readonly StyleRule[]): boolean {
  return rules.some(rule => Object.values(rule.declarations).some(value => value !== undefined && followsInValue(value)))
}

/** A component's tree by its name, with the tree id its styles and interactions are kept under. */
export type ComponentTreeLookup = (name: string) => { treeId: string, tree: NodeTree } | undefined

/**
 * The nodes of a page's tree (`treeId`), and of the components it shows, whose own styles or classes have a centre
 * that follows the pointer outside every node the pointer is followed over. An instance of a component inside a
 * followed node is inside it, and so is all of the component; a component's own followed node counts inside it.
 */
export function untrackedPointers(treeId: string, tree: NodeTree, interactions: SiteInteractions, styles: StyleSheet, components: ComponentTreeLookup = () => undefined): UntrackedPointer[] {
  const classes = new Set(styles.classes.filter(item => rulesFollowPointer(item.rules)).map(item => item.id))
  const found = new Map<string, UntrackedPointer>()
  const followedIn = (id: string) => new Set((Object.hasOwn(interactions.trees, id) ? interactions.trees[id]! : []).filter(followsPointer).map(item => item.trigger.node))
  const uses = (id: string, node: TreeNode) => {
    const local = styles.local?.[id]?.[node.id]
    if (local && rulesFollowPointer(local.rules)) return true
    return 'classes' in node && (node.classes ?? []).some(name => classes.has(name))
  }
  const visit = (id: string, nodes: readonly TreeNode[], tracked: boolean, followed: ReadonlySet<string>, open: ReadonlySet<string>) => {
    for (const node of nodes) {
      const inside = tracked || followed.has(node.id)
      // A component shown twice outside followed nodes is named once.
      if (!inside && uses(id, node)) found.set(JSON.stringify([id, node.id]), { tree: id, node: node.id })
      for (const [, children] of childLists(node)) visit(id, children, inside, followed, open)
      if (node.type !== 'component') continue
      const component = components(node.component)
      // A component that shows itself (refused when it is saved) is looked at once.
      if (!component || open.has(component.treeId)) continue
      visit(component.treeId, component.tree.nodes, inside, followedIn(component.treeId), new Set([...open, component.treeId]))
    }
  }
  visit(treeId, tree.nodes, false, followedIn(treeId), new Set([treeId]))
  return [...found.values()]
}
