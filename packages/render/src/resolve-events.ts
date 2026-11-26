import { isRecord, LINK_SCHEMES, type Expression } from '@shadestack/expressions'
import { ACCOUNT_STEPS, eventTagProblem, InteractionId, LOAD_ACTIONS, PluginName, RoutePath, SocketPath, type Action, type ElementNode, type EventHandler } from '@shadestack/tree'
import { addressOf } from './attributes.ts'
import type { TemplateAction, TemplateEvent, TemplateValue } from './resolved.ts'
import type { Ctx, IslandContext, Resolver } from './resolver.ts'

export function resolveEvents(r: Resolver, node: ElementNode, ctx: Ctx): TemplateEvent[] {
  const { report } = r
  const island = ctx.island
  if (!island || island.render !== 'client' || island.frame !== ctx.frame) {
    report(ctx, node.id, { code: 'event', reason: 'Events are answered only inside a client island of the same tree' })
    return []
  }
  const out: TemplateEvent[] = []
  const withEvent: Ctx = { ...ctx, live: new Set([...ctx.live, 'event']) }
  for (const handler of node.events!) {
    const problem = eventTagProblem(node.tag, handler.on)
    if (problem) {
      report(ctx, node.id, { code: 'event', reason: problem })
      continue
    }
    const actions = resolveActions(r, handler, node.id, withEvent, island)
    if (actions) out.push({ on: handler.on, ...(handler.key ? { key: handler.key } : {}), actions })
  }
  return out
}

/** What one action's resolving reads: the resolver, where it stands and how it refuses. */
interface ActionEnv {
  r: Resolver
  ctx: Ctx
  nodeId: string
  island: IslandContext
  /** Where the event is, as the issues name it. */
  place: string
  /** Reports why the actions can't run, and answers null (which stops them all). */
  refuse: (reason: string) => null
}

type ActionOf<Name extends Action['action']> = Extract<Action, { action: Name }>

/** The value an action's expression gives now or when it runs, or null when it gives nothing (reported). */
function valueOf(env: ActionEnv, expression: Expression): TemplateValue | null {
  return env.r.templateValue(expression, env.ctx, env.nodeId, env.place)
}

/** The type of the island's state of this name, or undefined when there is none. */
function typeOfState(island: IslandContext, name: string) {
  return Object.hasOwn(island.states, name) ? island.states[name]!.type : undefined
}

/** An event's actions, or null when one can't run (then none of them do). */
function resolveActions(r: Resolver, handler: EventHandler, nodeId: string, ctx: Ctx, island: IslandContext): TemplateAction[] | null {
  const place = `events.${handler.on}`
  const refuse = (reason: string) => {
    r.report(ctx, nodeId, { code: 'event', place, reason })
    return null
  }
  const env: ActionEnv = { r, ctx, nodeId, island, place, refuse }
  const out: TemplateAction[] = []
  for (const action of handler.actions as Action[]) {
    const name = action.action === 'callRoute' ? `callRoute ${action.method}` : action.action === 'account' ? `account ${action.step}` : action.action
    if (handler.on === 'load' && !LOAD_ACTIONS.has(name)) return refuse(`${name} can't run when the island loads`)
    const resolved = resolveAction(action, env)
    if (resolved === undefined) continue
    if (!resolved) return null
    out.push(resolved)
  }
  return out
}

/** One action as the template keeps it, null when it can't run, or undefined for a kind it doesn't know (left out). */
function resolveAction(action: Action, env: ActionEnv): TemplateAction | null | undefined {
  switch (action.action) {
    case 'setState': return resolveSetState(action, env)
    case 'toggleState': return resolveToggleState(action, env)
    case 'navigate': return resolveNavigate(action, env)
    case 'submitForm': return action
    case 'copyText': return resolveCopyText(action, env)
    case 'searchSite': return resolveSearchSite(action, env)
    case 'callRoute': return resolveCallRoute(action, env)
    case 'account': return resolveAccountStep(action, env)
    case 'listenSocket': return resolveListenSocket(action, env)
    case 'sendSocket': return resolveSendSocket(action, env)
    case 'playInteraction': return resolvePlayInteraction(action, env)
  }
  return undefined
}

function resolveSetState(action: ActionOf<'setState'>, env: ActionEnv): TemplateAction | null {
  const { island, refuse } = env
  if (!Object.hasOwn(island.states, action.state)) return refuse(`There is no state ${action.state}`)
  if (island.states[action.state]!.type === 'answer') return refuse(`${action.state} keeps a route's answer`)
  if (island.states[action.state]!.type === 'account') return refuse(`${action.state} keeps who is signed in`)
  if (island.states[action.state]!.type === 'socket') return refuse(`${action.state} keeps what a socket heard`)
  const value = valueOf(env, action.value)
  if (!value) return null
  return { action: 'setState', state: action.state, value }
}

function resolveToggleState(action: ActionOf<'toggleState'>, env: ActionEnv): TemplateAction | null {
  const { island, refuse } = env
  if (!Object.hasOwn(island.states, action.state) || island.states[action.state]!.type !== 'boolean') return refuse(`There is no on/off state ${action.state}`)
  return action
}

function resolveNavigate(action: ActionOf<'navigate'>, env: ActionEnv): TemplateAction | null {
  const { r, refuse } = env
  if (action.to.kind === 'literal') {
    try {
      if (!r.runtime.url(action.to.value, LINK_SCHEMES)) return refuse('A link needs an address')
    } catch {
      return refuse('The address is not allowed')
    }
    return { action: 'navigate', to: { value: action.to.value } }
  }
  const to = valueOf(env, action.to.expression)
  if (!to) return null
  if ('value' in to && isRecord(to.value)) {
    // A link field's value known now: its address, resolved here (the browser can't resolve an entry's).
    try {
      const address = r.runtime.url(addressOf(to.value, r.attributeContext), LINK_SCHEMES)
      if (!address) return refuse('A link needs an address')
      return { action: 'navigate', to: { value: address } }
    } catch {
      return refuse('The address is not allowed')
    }
  }
  return { action: 'navigate', to }
}

function resolveCopyText(action: ActionOf<'copyText'>, env: ActionEnv): TemplateAction | null {
  const { island, refuse } = env
  if (action.status !== undefined && (!Object.hasOwn(island.states, action.status) || island.states[action.status]!.type !== 'text')) return refuse(`There is no text state ${action.status}`)
  const text = valueOf(env, action.text)
  if (!text) return null
  return { action: 'copyText', text, ...(action.status !== undefined ? { status: action.status } : {}) }
}

function resolveSearchSite(action: ActionOf<'searchSite'>, env: ActionEnv): TemplateAction | null {
  const { island, refuse } = env
  const results = Object.hasOwn(island.states, action.results) ? island.states[action.results] : undefined
  if (results?.type !== 'list' || results.items !== 'searchResult') return refuse(`There is no list of search results ${action.results}`)
  const query = valueOf(env, action.query)
  if (!query) return null
  return { action: 'searchSite', query, results: action.results }
}

/** Why a route call can't run, or null. */
function callRouteProblem(action: ActionOf<'callRoute'>, island: IslandContext): string | null {
  if (!PluginName.safeParse(action.plugin).success || !RoutePath.safeParse(action.route).success) return 'The route is not a plugin\'s visitor route'
  if (action.result !== undefined && typeOfState(island, action.result) !== 'answer') return `There is no answer state ${action.result}`
  if (action.status !== undefined && typeOfState(island, action.status) !== 'text') return `There is no text state ${action.status}`
  return null
}

function resolveCallRoute(action: ActionOf<'callRoute'>, env: ActionEnv): TemplateAction | null {
  const problem = callRouteProblem(action, env.island)
  if (problem) return env.refuse(problem)
  let repeat: { every: number, while: TemplateValue, realtime?: true } | undefined
  if (action.repeat) {
    const condition = valueOf(env, action.repeat.while)
    if (!condition) return null
    repeat = { every: action.repeat.every, while: condition, ...(action.repeat.realtime ? { realtime: true as const } : {}) }
  }
  const query: Record<string, TemplateValue> = {}
  const body: Record<string, TemplateValue> = {}
  for (const [into, fields] of [[query, action.query], [body, action.body]] as const) {
    for (const [field, expression] of Object.entries(fields ?? {})) {
      const value = valueOf(env, expression)
      if (!value) return null
      into[field] = value
    }
  }
  return {
    action: 'callRoute',
    plugin: action.plugin,
    route: action.route,
    method: action.method,
    query,
    body,
    ...(action.form !== undefined ? { form: action.form } : {}),
    ...(action.idempotent ? { idempotent: true as const } : {}),
    ...(action.challenge ? { challenge: true as const } : {}),
    ...(repeat ? { repeat } : {}),
    ...(action.result !== undefined ? { result: action.result } : {}),
    ...(action.status !== undefined ? { status: action.status } : {})
  }
}

function resolveAccountStep(action: ActionOf<'account'>, env: ActionEnv): TemplateAction | null {
  const { island, refuse } = env
  if (!(ACCOUNT_STEPS as readonly string[]).includes(action.step)) return refuse('There is no such account step')
  if (typeOfState(island, action.status) !== 'text') return refuse(`There is no text state ${action.status}`)
  if (action.account !== undefined && typeOfState(island, action.account) !== 'account') return refuse(`There is no account state ${action.account}`)
  return {
    action: 'account',
    step: action.step,
    status: action.status,
    ...(action.account !== undefined ? { account: action.account } : {}),
    ...(action.form !== undefined ? { form: action.form } : {})
  }
}

function resolveListenSocket(action: ActionOf<'listenSocket'>, env: ActionEnv): TemplateAction | null {
  const { r, island, nodeId, ctx, refuse } = env
  if (!PluginName.safeParse(action.plugin).success || !SocketPath.safeParse(action.path).success) return refuse('The socket is not one a plugin gives visitors')
  if (typeOfState(island, action.socket) !== 'socket') return refuse(`There is no socket state ${action.socket}`)
  const params: Record<string, TemplateValue> = {}
  for (const [name, expression] of Object.entries(action.params ?? {})) {
    const value = valueOf(env, expression)
    if (!value) return null
    params[name] = value
  }
  // What runs after a message: the same checks and resolving as on load, and never a socket again.
  if (action.then?.some(then => then.action === 'listenSocket' || then.action === 'sendSocket')) return refuse('A socket does not open or send on a socket after a message')
  const then = action.then ? resolveActions(r, { on: 'load', actions: action.then }, nodeId, ctx, island) : []
  if (!then) return null
  return { action: 'listenSocket', plugin: action.plugin, path: action.path, socket: action.socket, params, then }
}

function resolveSendSocket(action: ActionOf<'sendSocket'>, env: ActionEnv): TemplateAction | null {
  const { island, refuse } = env
  if (!Object.hasOwn(island.states, action.socket) || island.states[action.socket]!.type !== 'socket') return refuse(`There is no socket state ${action.socket}`)
  const data: Record<string, TemplateValue> = {}
  for (const [name, expression] of Object.entries(action.data ?? {})) {
    const value = valueOf(env, expression)
    if (!value) return null
    data[name] = value
  }
  return { action: 'sendSocket', socket: action.socket, type: action.type, data }
}

function resolvePlayInteraction(action: ActionOf<'playInteraction'>, env: ActionEnv): TemplateAction | null {
  if (!InteractionId.safeParse(action.interaction).success) return env.refuse('The interaction is not known')
  // Its tree, so the runtime plays this tree's interaction of that name (a component's may share it).
  return { action: 'playInteraction', interaction: action.interaction, tree: env.ctx.frame.treeId }
}
