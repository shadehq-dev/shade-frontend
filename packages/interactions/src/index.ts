/**
 * `@shadestack/interactions`: the website editor's interactions (decision 0015, editor plan B5). Framework-free.
 * Interactions live beside the node trees (`@shadestack/tree`) as styles (`@shadestack/styles`) do, keyed by tree id,
 * and name the nodes of their own tree.
 *
 * - **The model** (`model.ts`): a trigger (load, hover, click, in view, scroll progress, or an island's action; or the
 *   pointer followed over a node, which plays nothing),
 *   target nodes, keyframes or a timeline of steps, a breakpoint scope and what reduced motion does. Values are typed
 *   as styles' are, never CSS text.
 * - `validateInteractions`: the gate before interactions are stored, against the trees and the styles.
 * - `untrackedPointers` (`pointer.ts`): the centres that follow the pointer where nothing follows it, which publishing refuses.
 * - **The page** (`page.ts`): `pageInteractions` (what one page needs, or null so it loads no runtime),
 *   `serializePageInteractions` (its JSON), `interactionNodes` (the nodes a renderer marks), `interactionLookup`
 *   (for `validateTree`'s `interactions`) and `interactionReferences` (what a saved tree no longer has).
 * - **The runtime** (`@shadestack/interactions/runtime`, `runtime.ts`): one small script on the Web Animations API, with
 *   no imports but the styles' property writer (`@shadestack/styles/write`), that a renderer loads only on pages with
 *   interactions; `play(id)` is `playInteraction`'s.
 */
/*
 * Exactly the names something outside this package imports through this entry point, the docs name, or that sit in the
 * signature of such a name (step 4 of the inventory refactor, batch F4). A name nothing outside imports stays out of
 * this list, and a new import from outside the package adds its line here. The tests of the package import its own
 * files directly.
 */
export {
  followsPointer,
  INTERACTIONS_VERSION,
  type AnimatedInteraction,
  type BreakpointScope,
  type Interaction,
  type InteractionAnimation,
  type InteractionKeyframe,
  type PointerInteraction,
  type PointerTrigger,
  type SiteInteractions,
  type TimelineStep,
  type Timing,
  type Trigger
} from './model.ts'
export {
  hasPauseControl,
  MAX_VALUES,
  validateInteractions,
  validateTreeInteractions,
  type InteractionIssue,
  type InteractionIssueCode,
  type ValidateInteractionsOptions,
  type ValidateInteractionsResult
} from './validate.ts'
export {
  interactionAttribute,
  interactionLookup,
  interactionNodes,
  interactionReferences,
  missingStyles,
  pageInteraction,
  pageInteractionNodes,
  pageInteractions,
  pageInteractionsJson,
  serializePageInteractions,
  widthBands,
  type BrokenReference,
  type MissingStyle
} from './page.ts'
export { untrackedPointers, type UntrackedPointer } from './pointer.ts'
export { EASING_CURVES, ENDLESS_COUNTED_MS, FLASH_WINDOW_MS, FOLD_MS, HIDING } from './flashes.ts'
export {
  bandConditions,
  BLUR_UNITS,
  DIRECTIONS,
  EASING_NAMES,
  EASINGS,
  ENDLESS_TRIGGERS,
  INTERACTION_ATTRIBUTE,
  InteractionError,
  MOTION_STORAGE_KEY,
  PAGE_INTERACTIONS_ID,
  PAGE_VERSION,
  POINTER_LEAVE,
  RANGES,
  readPageInteractions,
  REDUCED_MOTION,
  ROTATE_UNITS,
  SELF_STARTED_TRIGGERS,
  TRANSLATE_UNITS,
  TRIGGERS,
  type BandCondition,
  type Direction,
  type Easing,
  type InteractionErrorCode,
  type PageInteraction,
  type PageInteractions,
  type PageKeyframe,
  type PageStep,
  type PageTrigger,
  type ReducedMotion,
  type TriggerName,
  type WidthBand
} from './page-format.ts'
