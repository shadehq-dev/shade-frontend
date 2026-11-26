/**
 * `@shadestack/tree`: the website editor's page tree (decision 0014, editor plan B1). Framework-free; its types are the
 * contract the expressions (B2), styles (B3), rendering core (B4), interactions (B5), accessibility checker (B6), the
 * editor (track C) and core's blocks field (platform step 6) build on.
 *
 * - **Nodes** (`nodes.ts`): element, text, component instance, If/Else, Each, Slot, island and embed, in a versioned
 *   `NodeTree`, each with optional `locks` (C6); their strict schemas; `childLists` and friends to walk any node's lists.
 * - **Values** (`values.ts`): a literal or a binding; text per language (decision 0005); links, media images and data
 *   sources (decision 0005).
 * - **Expressions** (`expression.ts`): `@shadestack/expressions`' AST in bindings (decision 0014), the scope a binding
 *   sees, the checker hook and `createExpressionChecker`, which types expressions where they stand.
 * - **Events and actions** (`events.ts`): what elements inside client islands do when clicked, typed in or submitted.
 * - **HTML** (`html.ts`): the allowed tags and attributes; **URLs** (`urls.ts`): the scheme allow-lists;
 *   **embeds** (`embed.ts`): the first check on raw HTML.
 * - **Rules** (`nesting.ts`): what may stand where, shared by validation and the operations.
 * - **Components** (`components.ts`): what an instance is checked against, and `describeComponent` to compute where a
 *   component's slots stand and what it renders from its tree.
 * - `validateTree`: the gate before a tree is stored; `migrateTree` and `readTree`: schema versions.
 * - `insertNode`, `moveNode`, `removeNode`, `duplicateNode`, `updateNode`: immutable tree operations.
 * - `diffTrees`: what changed, node by node, for reviews.
 * - `editProblems` and friends: what each editor role (designer, builder, content editor) may change, and the locks.
 */
/*
 * Exactly the names something outside this package imports through this entry point, the docs name, or that sit in the
 * signature of such a name (step 4 of the inventory refactor, batch F2). A name nothing outside imports stays out of
 * this list, and a new import from outside the package adds its line here. What only tests use is in `@shadestack/tree/testing`.
 */
// Names
export {
  ClassId,
  ComponentName,
  createNodeId,
  isObjectMember,
  LanguageCode,
  Name,
  NodeId,
  OBJECT_MEMBERS
} from './names.ts'
// Expressions in bindings
export {
  createExpressionChecker,
  EVENT_TYPE,
  EXPECTED,
  Expression,
  PAGE_TYPE,
  propertyTypes,
  SCOPE_ROOTS,
  stateType,
  type ExpressionChecker,
  type ExpressionPlace,
  type ExpressionProblem,
  type Scope,
  type ScopeItem,
  type ScopeRoot,
  type ScopeState,
  type TypeEnvironment
} from './expression.ts'
// Events and actions
export {
  ACCOUNT_FIELDS,
  ACCOUNT_STATUSES,
  ACCOUNT_STEPS,
  Action,
  CALL_ROUTE_STATUSES,
  EVENT_KEYS,
  EVENT_NAMES,
  EVENT_TAGS,
  EventHandler,
  eventTagProblem,
  InteractionId,
  LOAD_ACTIONS,
  MAX_LOAD_INTERACTION_MS,
  MAX_REPEAT_MS,
  PluginName,
  ROUTE_METHODS,
  RoutePath,
  SOCKET_STATUSES,
  SocketPath,
  type AccountStatus,
  type AccountStep,
  type CallRouteStatus,
  type EventKey,
  type EventName,
  type InteractionInfo,
  type RouteMethod,
  type SocketStatus
} from './events.ts'
// Values
export {
  acceptsValue,
  Binding,
  binding,
  EntryLink,
  ImageLiteral,
  isBinding,
  LinkLiteral,
  literal,
  SourceLiteral,
  SourceName,
  textIn,
  Translated,
  VALUE_TYPES,
  type JsonValue,
  type Literal,
  type Value,
  type ValueType
} from './values.ts'
// URLs (the scheme allow-lists are `@shadestack/expressions`')
export { LINK_SCHEMES, MEDIA_SCHEMES, urlProblem, WEB_SCHEMES } from './urls.ts'
// HTML
export {
  attributeSpec,
  BINDABLE_ATTRIBUTES,
  bindingType,
  GLOBAL_ATTRIBUTES,
  isAllowedTag,
  isBindable,
  isEventAttribute,
  isVoid,
  tagSpec,
  type AttributeSpec,
  type ContentModel,
  type TagSpec
} from './html.ts'
// DOM names
export { BOUND_NAME, isBoundNameAllowed, isDomPropertyName } from './dom-names.ts'
// Embeds
export { decodeCharacterReference, embedProblem, MAX_EMBED } from './embed.ts'
// Nodes
export {
  childLists,
  childrenIn,
  emptyTree,
  listNames,
  MAX_STATE_OPTIONS,
  NodeLocks,
  NodeTree,
  SCHEMA_VERSION,
  StateOption,
  TreeNode,
  type AttributeLiteral,
  type ComponentNode,
  type EachNode,
  type ElementNode,
  type EmbedNode,
  type IfNode,
  type IslandNode,
  type ListName,
  type NodeType,
  type RouteRef,
  type SlotNode,
  type StateDeclaration,
  type StateRange,
  type TextNode
} from './nodes.ts'
// Components
export {
  describeComponent,
  PROPERTY_TYPES,
  type ComponentInterface,
  type ComponentLookup,
  type ComponentProperty,
  type ComponentShape,
  type ComponentSlot,
  type PropertyType
} from './components.ts'
// Definitions
export {
  instancesIn,
  placedSlots,
  validateComponent,
  type ComponentDefinition,
  type ComponentIssue,
  type ComponentRules,
  type ValidateComponentResult
} from './definitions.ts'
// Widgets
export { DIALOG_LEVELS, EMBED_RATIOS, isWidgetName, WIDGETS, type WidgetName } from './widgets.ts'
// Nesting rules
export {
  placeInside,
  placementProblem,
  TOP,
  type Place,
  type Problem,
  type TreeKind,
  type TreeRules
} from './nesting.ts'
// Limits
export { type TreeLimits } from './limits.ts'
// Walking trees
export { findNode, idsIn, walkNodes, type Ancestor, type FoundNode, type Location, type WalkContext } from './walk.ts'
// Validation
export {
  attributeProblem,
  holdsPassword,
  LOCKABLE_FIELDS,
  propertyProblem,
  validateTree,
  type IssueCode,
  type TreeIssue,
  type ValidateTreeOptions,
  type ValidateTreeResult,
  type VisitorRouteInfo
} from './validate.ts'
// Schema versions
export {
  asNodeTree,
  expressionsToAst,
  isNodeTree,
  migrateTree,
  MIGRATIONS,
  readTree,
  type MigrateTreeResult,
  type Migration
} from './migrations.ts'
// Tree operations
export {
  duplicateNode,
  insertNode,
  moveNode,
  removeNode,
  TreeOperationError,
  updateNode,
  type NodePatch,
  type OperationErrorCode,
  type Position
} from './operations.ts'
// Diffs
export { diffTrees, summarizeChanges, type ChangedNode, type NodeChange, type Parent, type TreeChange } from './diff.ts'
// What each editor role may change
export {
  editProblems,
  mayAddTo,
  mayChangeField,
  mayMoveOrRemove,
  RIGHTS_PROBLEMS,
  type EditorRole,
  type RightsProblem,
  type RightsProblemCode
} from './rights.ts'
