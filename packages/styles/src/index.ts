/**
 * `@shadestack/styles`: the website editor's styles (decision 0015, editor plan B3). Framework-free, with no
 * dependencies. Styles live beside the node trees (`@shadestack/tree`), keyed by class id and node id.
 *
 * - **The model** (`model.ts`): classes and local styles, each with rules per breakpoint or container query, state
 *   and pseudo-element; variables in collections with light and dark modes; breakpoints from a chosen base.
 * - **Values** (`values.ts`): typed CSS values, never free text; **properties** (`properties.ts`): the allow-list of
 *   CSS properties and what each takes.
 * - `validateStyles`: the gate before styles are stored; `compileStyles`: one ordered, minified CSS file at publish.
 * - **The cascade** (`cascade.ts`): the one order rules are written and read in; **origins** (`origin.ts`): where a
 *   value comes from, for the editor's indicators.
 * - **The theme** (`theme.ts`): a theme's tokens as the default variables, and as CSS (`themeToCss`, `fontFacesCss`).
 * - **Contrast** (`contrast.ts`): WCAG contrast of two colours in every mode, for the accessibility checker (B6).
 * - **References** (`references.ts`): what the styles and the trees disagree on.
 *
 * Renderers (B4) write an element's class ids in its `class` attribute, and `data-s="<tree hook>:<node id>"`
 * (`localStyleKey`) on a node with local styles (`LOCAL_STYLE_ATTRIBUTE`). Their own classes and custom properties
 * start with `shade-` (`RESERVED_CLASS_PREFIXES`), which styles never define.
 */
/*
 * Exactly the names something outside this package imports through this entry point, the docs name, or that sit in the
 * signature of such a name (step 4 of the inventory refactor, batch F2). A name nothing outside imports stays out of
 * this list, and a new import from outside the package adds its line here. What only tests use is in `@shadestack/styles/testing`.
 */
// Names
export {
  CLASS_ID,
  isName,
  isObjectMember,
  isReserved,
  KEY,
  NO_FOLD,
  NODE_ID,
  own,
  RESERVED_CLASS_PREFIXES,
  RESERVED_VARIABLE_PREFIXES,
  TREE_ID,
  VARIABLE_NAME
} from './names.ts'
// Limits
export { LIMITS, MAX_VALUES } from './limits.ts'
// The JSON guard
export { jsonProblem, plainCopy, type JsonGuard } from './json-guard.ts'
// The issue collector
export { hasControl, IssueCollector, isRecord, join, shownKey } from './issues.ts'
// Values
export {
  ABSOLUTE_UNITS,
  ANGLE_UNITS,
  AREA_NAME,
  BLUR_UNITS,
  CLIP_RADII,
  CLIP_SHAPES,
  FILTER_AMOUNTS,
  FLUID_UNITS,
  FONT_FAMILY,
  GENERIC_FONTS,
  GLOBAL_KEYWORDS,
  HEX_COLOR,
  length,
  LENGTH_UNITS,
  MAX_FILTER_AMOUNT,
  MAX_NUMBER,
  RADIAL_SHAPES,
  RADIAL_SIZES,
  rem,
  RESERVED_AREA_NAMES,
  STATE_NUMBER_UNITS,
  STOP_UNITS,
  TIME_UNITS,
  type AngleValue,
  type AreasValue,
  type AreaValue,
  type CalcValue,
  type ClipPoint,
  type ClipRadius,
  type ClipValue,
  type ColorLike,
  type ColorValue,
  type FilterFunction,
  type FilterValue,
  type FluidValue,
  type FontValue,
  type GradientStop,
  type GradientValue,
  type ImageValue,
  type KeywordValue,
  type LengthUnit,
  type LengthValue,
  type ListValue,
  type NumberValue,
  type PlacementValue,
  type RadialGradientValue,
  type RatioValue,
  type ShadowLayer,
  type ShadowValue,
  type SingleValue,
  type StringValue,
  type StyleValue,
  type TimeValue,
  type TrackSize,
  type TracksValue,
  type ValueKind,
  type StateNumberValue,
  type VarValue
} from './values.ts'
// The model
export {
  DEFAULT_FLUID_RANGE,
  emptyStyleSheet,
  ISLAND_STATE_NAME,
  ISLAND_STATE_OPTION,
  MEDIA_CONDITIONS,
  MODES,
  PSEUDO_ELEMENTS,
  STATE_SELECTORS,
  STATES,
  STYLES_VERSION,
  VARIABLE_TYPES,
  type Breakpoint,
  type BreakpointBase,
  type ContainerQuery,
  type Declarations,
  type IslandCondition,
  type LocalStyle,
  type MediaCondition,
  type Mode,
  type PseudoElement,
  type State,
  type StyleClass,
  type StyleRule,
  type StyleSheet,
  type SupportsCondition,
  type Variable,
  type VariableCollection,
  type VariableType
} from './model.ts'
// Properties
export { cssName, PROPERTIES, propertySpec, type PropertyGroup, type PropertySpec, type ValueSpec } from './properties.ts'
// Validation
export {
  validateStyles,
  VARIABLE_SPECS,
  type StyleIssue,
  type StyleIssueCode,
  type ValidateStylesResult
} from './validate.ts'
// Reading and writing styles
export {
  DOT_SEGMENT,
  ESCAPED_SEPARATOR,
  formatNumber,
  isSafeImageUrl,
  LOCAL_STYLE_ATTRIBUTE,
  localStyleKey,
  MEDIA_QUERIES,
  MODE_ATTRIBUTE,
  supportsCondition,
  treeHook,
  type ResolveMedia
} from './serialize.ts'
// The cascade
export {
  activeStates,
  breakpointsInOrder,
  cascadeOrder,
  IMPLIED_STATES,
  islandKey,
  ruleApplies,
  supportsKey,
  type PlacedRule,
  type StyleContext,
  type StyleSource
} from './cascade.ts'
// Variables
export { findVariable, resolveValue, sheetModes, type FoundVariable, type ResolvedValue } from './variables.ts'
// Compiling styles to CSS
export { compileStyles, cssProblem, type CompileOptions, type CompileResult, type CompileWarning } from './compile.ts'
// Origins
export {
  originOf,
  originsOf,
  type Contribution,
  type Editing,
  type Origin,
  type OriginKind,
  type StyledElement,
  type VariableOrigin
} from './origin.ts'
// The theme
export {
  fontFacesCss,
  themeStyleSheet,
  themeToCss,
  themeToCssVariables,
  themeVariables,
  themeWarnings,
  type FontFace,
  type ThemeColorsInput,
  type ThemeInput,
  type ThemeWarning
} from './theme.ts'
// Contrast
export {
  composite,
  consentContrastIssues,
  contrastInModes,
  contrastRatio,
  isLargeText,
  meetsContrast,
  parseHex,
  resolveColor,
  WCAG_MINIMUMS,
  type ColorInput,
  type ModeContrast,
  type Rgba
} from './contrast.ts'
// References
export { styleReferences, type StyleReferences, type StyleUsage } from './references.ts'
