import type { AngleValue, LengthValue, NumberValue, TimeValue, VarValue } from '@shadestack/styles'
import type { Direction, Easing, PointerLeave, ReducedMotion } from './page-format.ts'

/*
 * A site's interactions, kept beside its node trees as styles are (decision 0015): keyed by tree id, each naming the
 * nodes of its own tree it starts from and animates. The tree only refers to them by id (an island's
 * `playInteraction`, `@shadestack/tree`'s `InteractionId`); everything about what they do is here.
 *
 * | Part         | What it is                                                                                  |
 * | ------------ | ------------------------------------------------------------------------------------------- |
 * | `trigger`    | what starts it: load, hover, click, in view, scroll progress, or an island's action           |
 * |              | (or `pointer`: no animation, the pointer's place over the node for its styles to read)       |
 * | `targets`    | the nodes it animates, in the same tree                                                       |
 * | `animation`  | keyframes with one timing, or a timeline of steps, each with its own targets, keyframes, time |
 * | `scope`      | the breakpoints (styles' widths) it plays at                                                 |
 * | `reducedMotion` | what it does when the visitor asks for less motion                                       |
 *
 * Values are typed as styles' are (`@shadestack/styles`' `LengthValue`, `AngleValue`, `TimeValue`, `NumberValue`,
 * `VarValue`), never CSS text. Fractions (an offset, a threshold, a scroll position) and counts are plain numbers.
 */

/** What starts an interaction. A trigger's `node` is in the interaction's tree. */
export type Trigger
  = | { on: 'load' }
    /** Played only by an island's `playInteraction` (decision 0015). */
    | { on: 'action' }
    /** Plays while the pointer is over the node or focus is inside it; leaving plays it back. */
    | { on: 'hover', node: string }
    /**
     * Plays when the node is clicked, which only buttons, links, summaries and button-like inputs take (so the keyboard
     * clicks them too). `toggle`: a second click plays it back. Without it, each click plays it from the start.
     */
    | { on: 'click', node: string, toggle?: boolean | undefined }
    /** Plays when `threshold` (0–1) of the node is in view; `once` (default true): only the first time, else leaving plays it back. */
    | { on: 'inView', node: string, threshold: number, once?: boolean | undefined }
    /**
     * Follows the scroll between `start` and `end` (0–1): the page's, or, with `node`, the node's way through the
     * viewport (0 when its top reaches the bottom of the screen, 1 when its bottom leaves the top).
     */
    | { on: 'scrollProgress', node?: string | undefined, start: number, end: number }

/**
 * Follows a mouse or pen over the node: the runtime writes where it is on the node (`--shade-pointer-x` and
 * `--shade-pointer-y`, in percent of its box), which a radial gradient's centre of `'pointer'` reads, on the node and
 * inside it. Touch is left out, and so is reduced motion: there the centre stays at its rest. `leave` (default
 * `stay`): where the centre goes when the pointer leaves the node, staying where it was or back to its rest.
 */
export interface PointerTrigger {
  on: 'pointer'
  node: string
  leave?: PointerLeave | undefined
}

/**
 * One keyframe. A part left out is not animated by it; a translate part left out is 0. Colours are styles' colour
 * variables only (`{ kind: 'var', name }`), so they follow the site's modes. It turns about one axis at most: `rotate`
 * (in the plane), `rotateX` or `rotateY`, as CSS's `rotate` takes one. A turn about x or y, and `translateZ`, show depth
 * under a parent's `perspective` (styles).
 */
export interface InteractionKeyframe {
  /** Where it stands, 0–1, in order; absent: spread evenly. */
  offset?: number | undefined
  opacity?: NumberValue | undefined
  translateX?: LengthValue | undefined
  translateY?: LengthValue | undefined
  /** Towards the viewer: a length, never a percentage (`DEPTH_UNITS`). */
  translateZ?: LengthValue | undefined
  scale?: NumberValue | undefined
  rotate?: AngleValue | undefined
  rotateX?: AngleValue | undefined
  rotateY?: AngleValue | undefined
  blur?: LengthValue | undefined
  color?: VarValue | undefined
  backgroundColor?: VarValue | undefined
}

export interface Timing {
  duration: TimeValue
  delay?: TimeValue | undefined
  /** From `EASINGS`; default `ease`. */
  easing?: Easing | undefined
  /**
   * 1–10, whole; default 1. `infinite` repeats forever: on hover, or on what starts by itself when its tree has a
   * pause control (`shade:pause-motion`, WCAG 2.2.2); never under reduced motion.
   */
  iterations?: number | 'infinite' | undefined
  direction?: Direction | undefined
}

/** One step of a timeline: some of the interaction's targets (absent: all), from `at` into the timeline. */
export interface TimelineStep {
  targets?: string[] | undefined
  at?: TimeValue | undefined
  keyframes: InteractionKeyframe[]
  timing: Timing
}

export type InteractionAnimation
  = | { kind: 'keyframes', keyframes: InteractionKeyframe[], timing: Timing }
    | { kind: 'timeline', steps: TimelineStep[] }

/**
 * The breakpoints an interaction plays at: the base (the widths no breakpoint covers) and styles' breakpoints by
 * id, each meaning the widths where it is the one that applies (desktop-first: from the next narrower breakpoint up
 * to its width). Absent: every width.
 */
export interface BreakpointScope {
  base: boolean
  breakpoints: string[]
}

export interface AnimatedInteraction {
  /** Unique in its tree; what `playInteraction` names. */
  id: string
  /** What the editor shows. Never reaches the page. */
  label?: string | undefined
  trigger: Trigger
  targets: string[]
  animation: InteractionAnimation
  scope?: BreakpointScope | undefined
  /**
   * Under reduced motion nothing animates over time. Default `opacity`: drop movement, keep opacity and colours, and
   * go straight to the end state. `end`: the whole end state at once. `skip`: play nothing.
   */
  reducedMotion?: ReducedMotion | undefined
}

/**
 * The pointer followed over a node (`PointerTrigger`): no targets and no animation, since nothing plays; what follows is
 * in the styles. At most one in a tree, never inside a list (an Each), so a page follows one box per tree.
 */
export interface PointerInteraction {
  id: string
  label?: string | undefined
  trigger: PointerTrigger
  scope?: BreakpointScope | undefined
}

export type Interaction = AnimatedInteraction | PointerInteraction

/** Whether `interaction` follows the pointer rather than plays an animation. */
export const followsPointer = (interaction: Interaction): interaction is PointerInteraction => interaction.trigger.on === 'pointer'

export const INTERACTIONS_VERSION = 1

/** A site's interactions, by tree id: `{ version: 1, trees: { 'page-1': [ … ] } }`. */
export interface SiteInteractions {
  version: typeof INTERACTIONS_VERSION
  trees: Record<string, Interaction[]>
}

/** A time in milliseconds. */
export const milliseconds = (time: TimeValue): number => time.unit === 's' ? time.value * 1000 : time.value
