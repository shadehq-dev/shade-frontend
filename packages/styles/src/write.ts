/*
 * Custom properties a page's scripts write on an element, for its styles to read (decision 0015): the pointer's place
 * over a node that follows it (`@shadestack/interactions`' runtime). Imports nothing, so a runtime in the browser
 * carries this file and none of the compiler. Styles read these names only as the compiler writes them, each with its
 * rest as the fallback (`var(--shade-pointer-x,72%)`), so without a script the page shows the design as it is.
 */

/** The pointer's place over the node that follows it, from its box's left and top edges, in percent. */
export const POINTER_PROPERTIES = { x: 'shade-pointer-x', y: 'shade-pointer-y' } as const

/**
 * What a client island writes on its wrapper (`@shadestack/render/island`): its fixed sets' values as one attribute,
 * `name:value` each, space-separated (`data-shade-state="picked:site plan:pro"`), and each number with a range as
 * `--shade-value-<name>`, kept to its range. A style rule for an island's state and a number from an island read them.
 */
export const ISLAND_STATE_ATTRIBUTE = 'data-shade-state'
export const ISLAND_VALUE_PREFIX = 'shade-value-'

/** What a writer needs of an element: its inline style. */
export interface StyledElement {
  readonly style: Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>
}

/** What a writer needs of the browser: its frames. */
export interface FrameHost {
  requestAnimationFrame: (callback: () => void) => number
  cancelAnimationFrame: (handle: number) => void
}

export interface PropertyWriter {
  /** Writes `values` (custom property names without `--`, and their CSS) on `element` at the next frame; later values for the same element win. */
  set: (element: StyledElement, values: Readonly<Record<string, string>>) => void
  /** Removes `names` from `element` now, and drops what was waiting to be written there. */
  remove: (element: StyledElement, names: readonly string[]) => void
  /** Drops everything waiting and the frame it waited for. */
  stop: () => void
}

/**
 * A writer of custom properties that writes at most once per animation frame, whatever how often it is told to: a
 * pointer moves far more often than a screen draws. What it writes is the caller's to check; it never reads a value.
 */
export function createPropertyWriter(host: FrameHost): PropertyWriter {
  const waiting = new Map<StyledElement, Map<string, string>>()
  let frame: number | null = null
  const flush = () => {
    frame = null
    for (const [element, values] of waiting) for (const [name, value] of values) element.style.setProperty(`--${name}`, value)
    waiting.clear()
  }
  return {
    set(element, values) {
      const next = waiting.get(element) ?? new Map<string, string>()
      for (const [name, value] of Object.entries(values)) next.set(name, value)
      waiting.set(element, next)
      frame ??= host.requestAnimationFrame(flush)
    },
    remove(element, names) {
      const values = waiting.get(element)
      if (values) for (const name of names) values.delete(name)
      for (const name of names) element.style.removeProperty(`--${name}`)
    },
    stop() {
      if (frame !== null) host.cancelAnimationFrame(frame)
      frame = null
      waiting.clear()
    }
  }
}
