/*
 * The pages' small islands, in plain DOM: what each page's script needs to draw its part from a store's state. The
 * pages' server writes what the scripts need into `<body data-page>` (the account API's address, the language and the
 * words); the scripts read it with `pageSettings`.
 */
import type { Words } from './words.ts'

/** What a page's server tells its scripts. */
export interface PageSettings {
  /** Where the browser calls SHADE's account API: this site's own origin (`''`) or SHADE's address. */
  accountUrl: string
  language: string
  words: Words
}

export function pageSettings(): PageSettings {
  return JSON.parse(document.body.dataset.page ?? '{}') as PageSettings
}

type Child = Node | string | null | undefined | false
type Props = Record<string, string | number | boolean | null | undefined | ((event: Event) => void)>

/**
 * An element: `h('button', { type: 'button', onclick: remove }, 'Remove')`. A prop that starts with `on` is a listener,
 * `true` sets an attribute without a value, `false`, null and undefined leave it out; text children are text, never
 * HTML.
 */
export function h(tag: string, props: Props = {}, ...children: Child[]): HTMLElement {
  const element = document.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (typeof value === 'function') element.addEventListener(name.slice(2), value)
    else if (value === true) element.setAttribute(name, '')
    else if (value !== false && value !== null && value !== undefined) element.setAttribute(name, String(value))
  }
  for (const child of children) if (child) element.append(child)
  return element
}

/**
 * Replaces what `container` shows. The element that had the focus keeps it when the new content has one with the same
 * id, so a visitor moving through the free times with the keyboard stays where they were.
 */
export function show(container: Element, ...children: Child[]): void {
  const focused = container.contains(document.activeElement) ? document.activeElement?.id : undefined
  container.replaceChildren(...children.filter((child): child is Node | string => Boolean(child)))
  if (focused) document.getElementById(focused)?.focus()
}

/** Says `text` in a live region (`role="status"`): screen readers read it out once it changes. */
export function say(region: Element | null, text: string): void {
  if (region && region.textContent !== text) region.textContent = text
}
