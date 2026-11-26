/**
 * `@shadestack/expressions`: the website editor's expressions (decision 0015, editor plan B2). A typed tree, never code.
 * Framework-free, with no dependencies.
 *
 * - **The AST** (`ast.ts`): literals, paths, members, `!` and `-`, the binary operators, a ternary and calls;
 *   `readExpression`, the strict check every reader runs first, with the size and depth `LIMITS`.
 * - **Types** (`types.ts`) and **the type checker** (`check.ts`): `checkExpression(expression, scope, expected)`.
 * - **The approved functions** (`functions.ts`): formatting per locale, translate, text, list and math helpers.
 * - **One interpreter** (`evaluate.ts`) on **one runtime** (`runtime.ts`), which compiled code calls too.
 * - **Compilers** (`compile.ts`): template code for Astro and JSX, Vue and Svelte.
 * - **The formula bar's grammar** (`formula.ts`): `parseFormula` and `printFormula`, which round-trip.
 * - **URLs** (`urls.ts`): the scheme allow-lists and `urlProblem`, shared with the tree; `knownUrlProblem` checks the
 *   URL texts an expression gives that are known when it is saved, the runtime's `url` the rest when it runs.
 * - **Dates** (`dates.ts`): ISO days and moments, read strictly.
 *
 * `@shadestack/tree` stores expressions in its bindings and calls the checker through `createExpressionChecker`.
 */
/*
 * Exactly the names something outside this package imports through this entry point, the docs name, or that sit in the
 * signature of such a name (step 4 of the inventory refactor, batch F2). A name nothing outside imports stays out of
 * this list, and a new import from outside the package adds its line here.
 */
// Names
export { FORBIDDEN_NAMES, JS_RESERVED } from './names.ts'
// The AST, `readExpression` and the size limits
export {
  binary,
  BINARY_OPERATORS,
  call,
  conditional,
  expressionParts,
  LIMITS,
  lit,
  MAX_JSON_DEPTH,
  MAX_JSON_VALUES,
  not,
  path,
  readExpression,
  UNARY_OPERATORS,
  type BinaryNode,
  type BinaryOperator,
  type CallNode,
  type ConditionalNode,
  type Expression,
  type ExpressionIssue,
  type IssueCode,
  type LiteralNode,
  type LiteralValue,
  type MemberNode,
  type PathNode,
  type ReadExpressionResult,
  type UnaryNode,
  type UnaryOperator
} from './ast.ts'
// Types
export {
  assignable,
  describeType,
  optional,
  required,
  t,
  type Expected,
  type ExpressionType,
  type ObjectType,
  type ScalarKind,
  type TypeKind
} from './types.ts'
// Errors
export { ExpressionError, type ExpressionErrorCode } from './errors.ts'
// The approved functions
export {
  FUNCTIONS,
  type ArgumentProblem,
  type CheckedArgument,
  type ExpressionFunction,
  type RunContext
} from './functions.ts'
// The type checker
export { checkExpression, type CheckResult, type TypeScope } from './check.ts'
// The runtime
export { createRuntime, type Runtime, type RuntimeContext } from './runtime.ts'
// The interpreter
export { evaluate, type ScopeValues } from './evaluate.ts'
// The compilers
export {
  compileExpression,
  compileTemplate,
  UNBINDABLE_ATTRIBUTES,
  URL_ATTRIBUTES,
  type CompileOptions,
  type CompileTarget,
  type TemplatePlace
} from './compile.ts'
// The formula bar's grammar
export {
  formatFormula,
  parseFormula,
  printFormula,
  type ParseResult,
  type Span,
  type SyntaxProblem
} from './formula.ts'
// URLs
export {
  knownUrlProblem,
  LINK_SCHEMES,
  MAX_KNOWN_URLS,
  MAX_URL,
  MEDIA_SCHEMES,
  NEVER_SCHEMES,
  safeUrl,
  SITE_ONLY,
  TOO_MANY_URLS,
  urlProblem,
  WEB_SCHEMES
} from './urls.ts'
// Plain values
export { isRecord, type PlainValue } from './values.ts'
