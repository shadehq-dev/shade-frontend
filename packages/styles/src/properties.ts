import type { VariableType } from './model.ts'
import { ABSOLUTE_UNITS, type LengthUnit } from './values.ts'

/*
 * The CSS properties a style may set, each with the values it takes (editor plan: "CSS properties come from an
 * allow-list, with typed values"). A property that isn't here is refused, and so is a value of a kind, unit or
 * keyword its entry doesn't list. Each editor control maps 1:1 to one of these (C3).
 *
 * Only longhands are listed (`margin-top`, not `margin`; `row-gap` and `column-gap`, not `gap`), so no two properties
 * set the same thing and the origin rules (`origin.ts`) can say exactly where a value comes from. The order here is
 * the order declarations are written in. Three take a part of another's place, as CSS has them: `overflow` and
 * `overflow-x`/`overflow-y`, and `grid-area` and `grid-column`/`grid-row`; the narrower comes later, so in one rule it
 * wins, as it would in a stylesheet written by hand.
 */

/** What a property, or a variable of a type, takes. */
export interface ValueSpec {
  /** Keywords it takes, besides `inherit`, `initial` and `unset`. */
  keywords?: readonly string[]
  /** Lengths in these units (`%` and `fr` only when listed), and their range. */
  length?: { units: readonly LengthUnit[], min?: number, max?: number }
  /** Plain numbers, their range, and whether only whole numbers. */
  number?: { min?: number, max?: number, integer?: boolean }
  /** A fluid size (`clamp()`). */
  fluid?: boolean
  /** A length that adds or subtracts two lengths in `length`'s units (`calc(100% - 96px)`). */
  calc?: boolean
  color?: boolean
  angle?: boolean
  time?: boolean
  font?: boolean
  shadow?: boolean
  /** A shadow without spread or inset: what `text-shadow` takes (`shadow` values, a shadow variable's too). */
  textShadow?: boolean
  image?: boolean
  /** A gradient: linear or radial, repeating or not. */
  gradient?: boolean
  tracks?: boolean
  placement?: boolean
  /** A grid's named areas (`grid-template-areas`). */
  areas?: boolean
  /** One named grid area (`grid-area`). */
  area?: boolean
  /** Filter functions (`filter`, `backdrop-filter`). */
  filter?: boolean
  /** A clip shape (`clip-path`). */
  clip?: boolean
  ratio?: boolean
  /** A CSS string (`content`), only on `::before` and `::after`. */
  string?: boolean
  /** The variable types a `var()` may reference. */
  vars?: readonly VariableType[]
  /**
   * A variable is named, not read: written as its custom property (`--color-text`), never `var()`, so
   * `transition-property` can fade the variable itself (a colour variable is a registered `<color>`, `colorPropertiesCss`).
   */
  names?: boolean
  /**
   * It takes a list of up to `max` values of the kinds above, written with `separator` between them. `alone`: keywords
   * that are a whole value and never one of several, besides `none` (`background-size: cover`, never `cover 32px`).
   */
  list?: { max: number, separator: ' ' | ',', alone?: readonly string[] }
  /** Its list is a position: two values, the horizontal first unless both are keywords (`left 10px`, `top left`). */
  position?: boolean
  /**
   * Its list of two is an axis, one of these keywords, then an angle (`rotate: x 45deg`): a turn about that axis. A
   * single value is a turn in the plane, as without an axis.
   */
  axis?: readonly string[]
  /** Its list's third value is a depth (`translate: 0 0 40px`): a length in these units, never a percentage, in this range. */
  depth?: { units: readonly LengthUnit[], min: number, max: number }
}

export interface PropertySpec extends ValueSpec {
  /** For the editor's panels. */
  group: PropertyGroup
  /**
   * The name the compiler writes, when CSS knows the property only by another one: `text-stroke-width` is written
   * `-webkit-text-stroke-width`, the form every current browser supports (no unprefixed property exists).
   */
  css?: string
  /** It may change or go in a minor version, until a second, different use adopts it. */
  experimental?: boolean
}

export type PropertyGroup = 'layout' | 'flex' | 'grid' | 'columns' | 'size' | 'spacing' | 'position' | 'scroll' | 'typography' | 'background' | 'border' | 'effects' | 'mask' | 'forms'

const LENGTH = ABSOLUTE_UNITS
const LENGTH_PERCENT = [...ABSOLUTE_UNITS, '%'] as const
const SIZE_VARS = ['size'] as const
const COLOR_VARS = ['color'] as const

const SIZE_KEYWORDS = ['auto', 'min-content', 'max-content', 'fit-content'] as const
const ALIGN = ['normal', 'stretch', 'center', 'start', 'end', 'flex-start', 'flex-end', 'baseline'] as const
const JUSTIFY = ['normal', 'center', 'start', 'end', 'flex-start', 'flex-end', 'space-between', 'space-around', 'space-evenly', 'stretch'] as const
const BORDER_STYLES = ['none', 'solid', 'dashed', 'dotted', 'double'] as const
const OVERFLOW = ['visible', 'hidden', 'clip', 'scroll', 'auto'] as const
const POSITION_KEYWORDS = ['center', 'top', 'right', 'bottom', 'left'] as const
const BLEND_MODES = [
  'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light',
  'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'
] as const
const SNAP_AXES = ['x', 'y', 'both'] as const
/** The axes `rotate` may turn about. */
export const ROTATE_AXES = ['x', 'y', 'z'] as const
/** How far a depth (`translate`'s third value, `perspective`) may reach, either way. */
export const MAX_DEPTH = 10_000

/** A size (width, height, a gap, padding): a length or percentage, two of them added or subtracted, fluid, or a size variable. */
const size = (group: PropertyGroup, keywords: readonly string[] = [], min?: number): PropertySpec => ({
  group, keywords, length: { units: LENGTH_PERCENT, ...(min === undefined ? {} : { min }) }, calc: true, fluid: true, vars: SIZE_VARS
})
const colorProperty = (group: PropertyGroup, keywords: readonly string[] = ['transparent', 'currentcolor']): PropertySpec => ({ group, keywords, color: true, vars: COLOR_VARS })
const keywords = (group: PropertyGroup, list: readonly string[]): PropertySpec => ({ group, keywords: list })
/** A background's or a mask's image size: a width and a height (`32px 32px`, a tile of a gradient, which has no size of its own), or one keyword. */
const layerSize = (group: PropertyGroup): PropertySpec => ({ group, keywords: ['auto', 'cover', 'contain'], length: { units: LENGTH_PERCENT, min: 0 }, calc: true, list: { max: 2, separator: ' ', alone: ['cover', 'contain'] } })
const layerPosition = (group: PropertyGroup): PropertySpec => ({ group, keywords: POSITION_KEYWORDS, length: { units: LENGTH_PERCENT }, calc: true, list: { max: 2, separator: ' ' }, position: true })
const layerRepeat = (group: PropertyGroup): PropertySpec => keywords(group, ['repeat', 'no-repeat', 'repeat-x', 'repeat-y', 'space', 'round'])

const SIDES = ['top', 'right', 'bottom', 'left'] as const
const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const
const each = <T extends string>(names: readonly T[], spec: (name: T) => [string, PropertySpec]) => Object.fromEntries(names.map(spec))

/** Every property a style may set. */
export const PROPERTIES: Readonly<Record<string, PropertySpec>> = Object.freeze({
  // Layout
  'display': keywords('layout', ['block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'flow-root', 'contents', 'none']),
  'box-sizing': keywords('layout', ['border-box', 'content-box']),
  'overflow': keywords('layout', OVERFLOW),
  'overflow-x': keywords('layout', OVERFLOW),
  'overflow-y': keywords('layout', OVERFLOW),
  'visibility': keywords('layout', ['visible', 'hidden', 'collapse']),
  // Flex
  'flex-direction': keywords('flex', ['row', 'row-reverse', 'column', 'column-reverse']),
  'flex-wrap': keywords('flex', ['nowrap', 'wrap', 'wrap-reverse']),
  'flex-grow': { group: 'flex', number: { min: 0, max: 1000 } },
  'flex-shrink': { group: 'flex', number: { min: 0, max: 1000 } },
  'flex-basis': size('flex', ['auto', 'content', 'min-content', 'max-content'], 0),
  'order': { group: 'flex', number: { min: -1000, max: 1000, integer: true } },
  'justify-content': keywords('flex', JUSTIFY),
  'align-items': keywords('flex', ALIGN),
  'align-content': keywords('flex', JUSTIFY),
  'align-self': keywords('flex', ['auto', ...ALIGN]),
  'justify-items': keywords('flex', ALIGN),
  'justify-self': keywords('flex', ['auto', ...ALIGN]),
  'row-gap': size('flex', ['normal'], 0),
  'column-gap': size('flex', ['normal'], 0),
  // Grid
  'grid-template-columns': { group: 'grid', keywords: ['none'], tracks: true },
  'grid-template-rows': { group: 'grid', keywords: ['none'], tracks: true },
  'grid-template-areas': { group: 'grid', keywords: ['none'], areas: true },
  'grid-auto-flow': keywords('grid', ['row', 'column', 'dense', 'row dense', 'column dense']),
  'grid-area': { group: 'grid', keywords: ['auto'], area: true },
  'grid-column': { group: 'grid', keywords: ['auto'], placement: true },
  'grid-row': { group: 'grid', keywords: ['auto'], placement: true },
  // Columns (the gap between them is `column-gap`)
  'column-count': { group: 'columns', keywords: ['auto'], number: { min: 1, max: 12, integer: true } },
  'column-width': { group: 'columns', keywords: ['auto'], length: { units: LENGTH, min: 0 }, vars: SIZE_VARS },
  'column-rule-width': { group: 'columns', keywords: ['thin', 'medium', 'thick'], length: { units: LENGTH, min: 0, max: 1000 }, vars: SIZE_VARS },
  'column-rule-style': keywords('columns', BORDER_STYLES),
  'column-rule-color': colorProperty('columns'),
  // Size
  'width': size('size', SIZE_KEYWORDS, 0),
  'height': size('size', SIZE_KEYWORDS, 0),
  'min-width': size('size', SIZE_KEYWORDS, 0),
  'min-height': size('size', SIZE_KEYWORDS, 0),
  'max-width': size('size', ['none', ...SIZE_KEYWORDS.slice(1)], 0),
  'max-height': size('size', ['none', ...SIZE_KEYWORDS.slice(1)], 0),
  'aspect-ratio': { group: 'size', keywords: ['auto'], ratio: true, number: { min: 0.01, max: 100 } },
  'object-fit': keywords('size', ['fill', 'contain', 'cover', 'none', 'scale-down']),
  'object-position': { group: 'size', keywords: POSITION_KEYWORDS, length: { units: LENGTH_PERCENT }, calc: true, list: { max: 2, separator: ' ' }, position: true },
  // Spacing
  ...each(SIDES, side => [`margin-${side}`, size('spacing', ['auto'])]),
  ...each(SIDES, side => [`padding-${side}`, size('spacing', [], 0)]),
  // Position
  'position': keywords('position', ['static', 'relative', 'absolute', 'fixed', 'sticky']),
  ...each(SIDES, side => [side, size('position', ['auto'])]),
  'z-index': { group: 'position', keywords: ['auto'], number: { min: -1000, max: 10000, integer: true }, vars: ['number'] },
  // Scroll
  'scroll-snap-type': keywords('scroll', ['none', ...SNAP_AXES, ...SNAP_AXES.flatMap(axis => [`${axis} mandatory`, `${axis} proximity`])]),
  'scroll-snap-align': keywords('scroll', ['none', 'start', 'end', 'center']),
  ...each(SIDES, side => [`scroll-padding-${side}`, size('scroll', ['auto'], 0)]),
  // How far an anchor's target stays from the edge when scrolled to, e.g. below a sticky bar (UI review 6a): lengths only.
  ...each(SIDES, side => [`scroll-margin-${side}`, { group: 'scroll', keywords: [], length: { units: LENGTH }, calc: true, vars: SIZE_VARS }]),
  // Typography
  'font-family': { group: 'typography', font: true, vars: ['font'] },
  'font-size': { group: 'typography', length: { units: LENGTH_PERCENT, min: 0 }, fluid: true, vars: SIZE_VARS },
  'font-weight': { group: 'typography', keywords: ['normal', 'bold', 'lighter', 'bolder'], number: { min: 1, max: 1000 }, vars: ['number'] },
  'font-style': keywords('typography', ['normal', 'italic']),
  'line-height': { group: 'typography', keywords: ['normal'], number: { min: 0, max: 10 }, length: { units: LENGTH_PERCENT, min: 0 }, vars: ['number', 'size'] },
  'letter-spacing': { group: 'typography', keywords: ['normal'], length: { units: ['px', 'rem', 'em'], min: -10, max: 10 }, vars: SIZE_VARS },
  'color': colorProperty('typography'),
  // An outline around each letter, often with a transparent `color` (outlined words); experimental.
  'text-stroke-width': { group: 'typography', keywords: [], length: { units: ['px'], min: 0, max: 8 }, vars: SIZE_VARS, css: '-webkit-text-stroke-width', experimental: true },
  'text-stroke-color': { ...colorProperty('typography'), css: '-webkit-text-stroke-color', experimental: true },
  'text-align': keywords('typography', ['start', 'end', 'left', 'right', 'center', 'justify']),
  'text-transform': keywords('typography', ['none', 'uppercase', 'lowercase', 'capitalize']),
  'text-decoration-line': keywords('typography', ['none', 'underline', 'overline', 'line-through']),
  'text-decoration-color': colorProperty('typography'),
  'text-decoration-style': keywords('typography', ['solid', 'double', 'dotted', 'dashed', 'wavy']),
  'text-decoration-thickness': { group: 'typography', keywords: ['auto', 'from-font'], length: { units: ['px', 'em', 'rem'], min: 0, max: 100 } },
  'text-underline-offset': { group: 'typography', keywords: ['auto'], length: { units: ['px', 'em', 'rem'], min: -100, max: 100 } },
  'text-wrap': keywords('typography', ['wrap', 'nowrap', 'balance', 'pretty']),
  'text-shadow': { group: 'typography', keywords: ['none'], textShadow: true, vars: ['shadow'] },
  'white-space': keywords('typography', ['normal', 'nowrap', 'pre', 'pre-wrap', 'pre-line', 'break-spaces']),
  'word-break': keywords('typography', ['normal', 'break-all', 'keep-all']),
  'overflow-wrap': keywords('typography', ['normal', 'break-word', 'anywhere']),
  'list-style-type': keywords('typography', ['none', 'disc', 'circle', 'square', 'decimal', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman']),
  'content': { group: 'typography', keywords: ['none'], string: true },
  // Background
  'background-color': colorProperty('background'),
  'background-image': { group: 'background', keywords: ['none'], image: true, gradient: true },
  'background-size': layerSize('background'),
  'background-position': layerPosition('background'),
  'background-repeat': layerRepeat('background'),
  // Border
  ...each(SIDES, side => [`border-${side}-width`, { group: 'border', keywords: ['thin', 'medium', 'thick'], length: { units: LENGTH, min: 0, max: 1000 }, vars: SIZE_VARS }]),
  ...each(SIDES, side => [`border-${side}-style`, keywords('border', BORDER_STYLES)]),
  ...each(SIDES, side => [`border-${side}-color`, colorProperty('border')]),
  ...each(CORNERS, corner => [`border-${corner}-radius`, { group: 'border', length: { units: LENGTH_PERCENT, min: 0 }, vars: ['radius', 'size'] }]),
  'outline-width': { group: 'border', keywords: ['thin', 'medium', 'thick'], length: { units: LENGTH, min: 0, max: 100 }, vars: SIZE_VARS },
  'outline-style': keywords('border', ['none', 'auto', ...BORDER_STYLES.slice(1)]),
  'outline-color': colorProperty('border'),
  'outline-offset': { group: 'border', length: { units: LENGTH, min: -100, max: 100 }, vars: SIZE_VARS },
  // Effects
  'opacity': { group: 'effects', number: { min: 0, max: 1 }, vars: ['number'] },
  'box-shadow': { group: 'effects', keywords: ['none'], shadow: true, vars: ['shadow'] },
  // A turn in the plane, or about an axis (`x 45deg`, experimental: a 3D turn needs a `perspective` above it).
  'rotate': { group: 'effects', keywords: ['none'], angle: true, list: { max: 2, separator: ' ' }, axis: ROTATE_AXES },
  'scale': { group: 'effects', keywords: ['none'], number: { min: 0, max: 100 }, list: { max: 2, separator: ' ' } },
  // Across, down and, experimental, a depth towards the viewer (`0 0 40px`).
  'translate': { group: 'effects', keywords: ['none'], length: { units: LENGTH_PERCENT }, calc: true, list: { max: 3, separator: ' ' }, depth: { units: LENGTH, min: -MAX_DEPTH, max: MAX_DEPTH } },
  // The point `rotate` and `scale` turn and grow around (`transform` itself isn't listed: these three cover it).
  'transform-origin': { group: 'effects', keywords: POSITION_KEYWORDS, length: { units: LENGTH_PERCENT }, calc: true, list: { max: 2, separator: ' ' }, position: true },
  // Depth (experimental): how far the viewer stands from the children of an element with `perspective`, and where; whether
  // its children keep their own depth (`preserve-3d`) or are drawn flat into it; whether a turned element's back shows.
  'perspective': { group: 'effects', keywords: ['none'], length: { units: LENGTH, min: 0, max: MAX_DEPTH }, vars: SIZE_VARS, experimental: true },
  'perspective-origin': { group: 'effects', keywords: POSITION_KEYWORDS, length: { units: LENGTH_PERCENT }, calc: true, list: { max: 2, separator: ' ' }, position: true, experimental: true },
  'transform-style': { ...keywords('effects', ['flat', 'preserve-3d']), experimental: true },
  'backface-visibility': { ...keywords('effects', ['visible', 'hidden']), experimental: true },
  'filter': { group: 'effects', keywords: ['none'], filter: true },
  'backdrop-filter': { group: 'effects', keywords: ['none'], filter: true },
  'mix-blend-mode': keywords('effects', BLEND_MODES),
  'clip-path': { group: 'effects', keywords: ['none'], clip: true },
  // Mask (experimental): a gradient whose transparent parts hide the element, sized, placed and repeated as a
  // background's image is. Written as the standard properties, which every current browser takes.
  'mask-image': { group: 'mask', keywords: ['none'], gradient: true, experimental: true },
  'mask-size': { ...layerSize('mask'), experimental: true },
  'mask-position': { ...layerPosition('mask'), experimental: true },
  'mask-repeat': { ...layerRepeat('mask'), experimental: true },
  // A colour variable by name transitions the variable itself: what is drawn from it inside a gradient, a mask or a
  // filter fades with the rest of the page when the mode switches.
  'transition-property': { group: 'effects', keywords: ['none', 'all', 'opacity', 'color', 'background-color', 'border-color', 'box-shadow', 'translate', 'scale', 'rotate', 'outline-color'], vars: ['color'], names: true, list: { max: 16, separator: ',' } },
  'transition-duration': { group: 'effects', time: true },
  'transition-timing-function': keywords('effects', ['ease', 'ease-in', 'ease-out', 'ease-in-out', 'linear']),
  'transition-delay': { group: 'effects', time: true },
  'cursor': keywords('effects', ['auto', 'default', 'pointer', 'text', 'move', 'not-allowed', 'grab', 'grabbing', 'help', 'wait']),
  'pointer-events': keywords('effects', ['auto', 'none']),
  'user-select': keywords('effects', ['auto', 'none', 'text', 'all']),
  // Forms
  'accent-color': colorProperty('forms', ['auto', 'currentcolor']),
  'resize': keywords('forms', ['none', 'both', 'horizontal', 'vertical', 'block', 'inline'])
})

/** The spec of `name`, or undefined when it isn't on the allow-list (read by own key only). */
export function propertySpec(name: string): PropertySpec | undefined {
  return Object.hasOwn(PROPERTIES, name) ? PROPERTIES[name] : undefined
}

/** The name `name` is written with in CSS: its own, or the one its entry gives (`css`). */
export function cssName(name: string): string {
  return propertySpec(name)?.css ?? name
}

/** The allow-list's name of a property as the compiler writes it, or undefined when the compiler never writes it. */
const BY_CSS_NAME: ReadonlyMap<string, string> = new Map(Object.entries(PROPERTIES).map(([name, spec]) => [spec.css ?? name, name]))
export const propertyOfCss = (written: string): string | undefined => BY_CSS_NAME.get(written)

/** The properties in their written order. */
export const PROPERTY_ORDER: ReadonlyMap<string, number> = new Map(Object.keys(PROPERTIES).map((name, index) => [name, index]))

/**
 * Properties children inherit from their parent unless they set them. The origin rules (`origin.ts`) say a value of
 * these may also come from an ancestor; which ancestor is the editor's to look up in the tree.
 */
export const INHERITED: ReadonlySet<string> = new Set([
  'visibility', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'color',
  'text-stroke-width', 'text-stroke-color', 'text-align', 'text-transform', 'text-wrap', 'text-shadow', 'white-space', 'word-break', 'overflow-wrap', 'list-style-type', 'cursor',
  'pointer-events', 'accent-color'
])
