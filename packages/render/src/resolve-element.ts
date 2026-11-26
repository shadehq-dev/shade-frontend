import { ExpressionError, isRecord, type Runtime } from '@shadestack/expressions'
import { LOCAL_STYLE_ATTRIBUTE, localStyleKey } from '@shadestack/styles'
import { attributeProblem, attributeSpec, ClassId, holdsPassword, isBindable, isBinding, isEventAttribute, isVoid, placeInside, tagSpec, type AttributeLiteral, type AttributeSpec, type ElementNode, type Value } from '@shadestack/tree'
import { attributeValue, MEDIA_FILE_SCHEMES, mediaUrl, type AttributeContext, type MediaFile } from './attributes.ts'
import { resolveEvents } from './resolve-events.ts'
import type { AttributeValues, LiveAttribute, TemplateElement, TemplateNode } from './resolved.ts'
import { INTERACTION_ATTRIBUTE, type Ctx, type Resolver } from './resolver.ts'

/** The sources of a media library image: its own format's sizes, and each other format's (avif before webp). */
function imageSources(runtime: Runtime, url: string, file: MediaFile): { own: string[], formats: [string, string[]][] } {
  const own: string[] = []
  const formats = new Map<string, string[]>()
  for (const variant of file.variants ?? []) {
    try {
      const address = runtime.url(variant.url, MEDIA_FILE_SCHEMES)
      if (!address || address.includes(',') || !Number.isInteger(variant.width) || variant.width <= 0) continue
      const candidate = `${address} ${variant.width}w`
      const type = variant.type
      if (type !== undefined && (typeof type !== 'string' || !/^image\/[a-z0-9.+-]{1,40}$/.test(type))) continue
      if (!type || type === file.type) own.push(candidate)
      else formats.set(type, [...formats.get(type) ?? [], candidate])
    } catch {
      // An address the media library shouldn't give: that size is left out.
    }
  }
  // The original as the largest of its own format, when the others are in `srcset` too.
  if (own.length && Number.isInteger(file.width) && file.width! > 0 && !url.includes(',')) own.push(`${url} ${file.width}w`)
  const rank = (type: string) => (type === 'image/avif' ? 0 : type === 'image/webp' ? 1 : 2)
  return { own, formats: [...formats].sort(([a], [b]) => rank(a) - rank(b)) }
}

/**
 * A media library file where only `accept`'s types go (`image/*`, `video/*`, `text/vtt`), as `mediaUrl` resolves it:
 * one of another type (a PDF as a video, a video as an image) throws. A file the caller gives no type for is taken.
 */
function mediaOfType(mediaId: string, accept: readonly string[], context: AttributeContext): { url: string, file: MediaFile } {
  const found = mediaUrl({ mediaId }, context)
  const type = found.file.type
  if (type !== undefined && !accept.some(entry => entry === type || (entry.endsWith('/*') && type.startsWith(entry.slice(0, -1))))) {
    throw new ExpressionError('type', `The file is ${type}; this place takes ${accept.join(' or ')}`)
  }
  return found
}

/** What an element's attributes resolve to: the values written, those that change in the browser and the library image. */
interface ElementAttributes {
  attributes: AttributeValues
  live: LiveAttribute[]
  image: { url: string, file: MediaFile } | null
}

/** What the save gate checked, again: this tree may never have passed it. Throws for a literal the spec refuses. */
function checkLiteral(spec: AttributeSpec, value: unknown): void {
  const problem = attributeProblem(spec, value)
  if (problem) throw new ExpressionError(spec.kind === 'url' || spec.kind === 'image' || spec.kind === 'media' ? 'url' : 'type', `The attribute ${problem}`)
}

/** Writes one resolved attribute into `collected`; throws for a value the attribute refuses. */
function writeAttribute(r: Resolver, collected: ElementAttributes, name: string, spec: AttributeSpec, value: Value<AttributeLiteral>, resolved: unknown): void {
  const { attributeContext, spendText } = r
  const { attributes } = collected
  if (value.kind === 'literal') checkLiteral(spec, resolved)
  if (spec.kind === 'image' && isRecord(resolved) && typeof resolved.mediaId === 'string') {
    collected.image = mediaOfType(resolved.mediaId, ['image/*'], attributeContext)
    attributes[name] = collected.image.url
    spendText(collected.image.url)
    return
  }
  if (spec.kind === 'media' && isRecord(resolved) && typeof resolved.mediaId === 'string') {
    const { url } = mediaOfType(resolved.mediaId, spec.accept, attributeContext)
    attributes[name] = url
    spendText(url)
    return
  }
  const written = attributeValue(spec, resolved, attributeContext, value.kind === 'literal')
  if (written !== null) attributes[name] = written
  if (typeof written === 'string') spendText(written)
}

/** One attribute of the node: refused, left out when it fails, kept for the browser when it changes, else written. */
function resolveAttribute(r: Resolver, node: ElementNode, ctx: Ctx, collected: ElementAttributes, name: string, value: Value<AttributeLiteral>): void {
  const spec = attributeSpec(node.tag, name)
  if (!spec || isEventAttribute(name)) {
    r.report(ctx, node.id, { code: 'attribute', place: `attributes.${name}`, reason: `<${node.tag}> does not take ${name}` })
    return
  }
  if (isBinding(value) && !isBindable(spec)) {
    r.report(ctx, node.id, { code: 'attribute', place: `attributes.${name}`, reason: `${name} takes a literal only` })
    return
  }
  const resolved = r.resolveValue(value, ctx, node.id, `attributes.${name}`)
  if (resolved.kind === 'failed') return
  if (resolved.kind === 'live') {
    collected.live.push({ name, spec, value: resolved.value })
    return
  }
  try {
    writeAttribute(r, collected, name, spec, value, resolved.value)
  } catch (error) {
    r.failed(ctx, node.id, `attributes.${name}`, error)
  }
}

function resolveAttributes(r: Resolver, node: ElementNode, ctx: Ctx): ElementAttributes {
  const collected: ElementAttributes = { attributes: {}, live: [], image: null }
  for (const [name, value] of Object.entries(node.attributes ?? {})) resolveAttribute(r, node, ctx, collected, name, value)
  return collected
}

/**
 * A password field stands only in a client island, where the account action sends its form (the save gate
 * checked it; this tree may never have passed it). Its form posts, so one sent before the island's script runs
 * never puts the password in the address. Reports and returns true for a field outside one.
 */
function refusesPassword(r: Resolver, node: ElementNode, ctx: Ctx, attributes: AttributeValues): boolean {
  if (node.tag !== 'input' || attributes.type !== 'password' || ctx.island?.render === 'client') return false
  r.report(ctx, node.id, { code: 'attribute', place: 'attributes.type', reason: 'A password field stands only in an interactive part' })
  return true
}

/**
 * From the media library: the other sizes and formats, the dimensions, lazy loading, the alt text it has. Fills what
 * the tree left out of `attributes` and returns the sources of the other formats, for a `<picture>`.
 */
function imageAttributes(r: Resolver, image: { url: string, file: MediaFile }, attributes: AttributeValues): [string, string[]][] {
  const sources = imageSources(r.runtime, image.url, image.file)
  if (sources.own.length) {
    attributes.srcset = sources.own.join(', ')
    attributes.sizes ??= '100vw'
    r.spendText(attributes.srcset)
  }
  if (attributes.width === undefined && Number.isInteger(image.file.width) && image.file.width! > 0) attributes.width = String(image.file.width)
  if (attributes.height === undefined && Number.isInteger(image.file.height) && image.file.height! > 0) attributes.height = String(image.file.height)
  if (attributes.alt === undefined && typeof image.file.alt === 'string' && image.file.alt) {
    attributes.alt = image.file.alt
    r.spendText(image.file.alt)
  }
  if (attributes.loading === undefined) attributes.loading = 'lazy'
  return sources.formats
}

/**
 * Alt text is required; an empty one (`alt=""`) marks an image as decorative. Without either, the image is
 * written as decorative, so a screen reader never reads out its file name, and the editor is told.
 */
function altRule(r: Resolver, node: ElementNode, ctx: Ctx, { attributes, live }: ElementAttributes): void {
  if (attributes.alt !== undefined || live.some(attribute => attribute.name === 'alt')) return
  r.report(ctx, node.id, { code: 'attribute', place: 'attributes.alt', reason: 'An image needs alt text, or an empty one when it is decorative' })
  attributes.alt = ''
}

function styleAttributes(r: Resolver, node: ElementNode, ctx: Ctx, attributes: AttributeValues): void {
  const own = (node.classes ?? []).filter(name => ClassId.safeParse(name).success)
  for (const name of own) r.classes.add(name)
  if (own.length) attributes.class = own.join(' ')
  const styled = r.input.localStyles
  if (styled && Object.hasOwn(styled, ctx.frame.treeId) && Object.hasOwn(styled[ctx.frame.treeId]!, node.id)) {
    const key = localStyleKey(ctx.frame.treeId, node.id)
    attributes[LOCAL_STYLE_ATTRIBUTE] = key
    r.localStyles.add(key)
  } else if (r.input.edit) {
    // In the editor every element can take local styles before they are saved (editor plan C3).
    attributes[LOCAL_STYLE_ATTRIBUTE] = localStyleKey(ctx.frame.treeId, node.id)
  }
}

function interactionAttributes(r: Resolver, node: ElementNode, ctx: Ctx, attributes: AttributeValues): void {
  const animated = r.input.interactionNodes
  // The interactions' runtime finds its nodes by their tree id and node id as they are (`interactionAttribute`).
  const interactionKey = `${ctx.frame.treeId}:${node.id}`
  if (animated && Object.hasOwn(animated, ctx.frame.treeId) && Object.hasOwn(animated[ctx.frame.treeId]!, node.id)) {
    attributes[INTERACTION_ATTRIBUTE] = interactionKey
    r.interactions.add(interactionKey)
  } else if (r.input.edit) {
    // In the editor every element can be animated before its interactions are saved (editor plan C7).
    attributes[INTERACTION_ATTRIBUTE] = interactionKey
  }
}

/** Other formats of a media library image: a `<picture>` with a source per format, the image itself last. */
function pictureOf(r: Resolver, element: TemplateElement, picture: [string, string[]][], mark: AttributeValues): TemplateNode {
  const sizes = typeof element.attributes.sizes === 'string' ? element.attributes.sizes : '100vw'
  return {
    kind: 'element',
    tag: 'picture',
    attributes: { ...mark },
    children: [
      ...picture.map(([type, candidates]): TemplateNode => {
        r.spend()
        const srcset = candidates.join(', ')
        r.spendText(srcset)
        return { kind: 'element', tag: 'source', attributes: { type, srcset, sizes }, children: [] }
      }),
      element
    ]
  }
}

export function resolveElement(r: Resolver, node: ElementNode, ctx: Ctx): TemplateNode[] {
  if (!tagSpec(node.tag)) {
    r.report(ctx, node.id, { code: 'tag', reason: `<${node.tag}> is not an allowed tag` })
    return []
  }
  const collected = resolveAttributes(r, node, ctx)
  const { attributes, live, image } = collected
  if (refusesPassword(r, node, ctx, attributes)) return []
  if (node.tag === 'form' && holdsPassword(node)) attributes.method = 'post'
  const picture = node.tag === 'img' && image ? imageAttributes(r, image, attributes) : []
  if (node.tag === 'img') altRule(r, node, ctx, collected)
  styleAttributes(r, node, ctx, attributes)
  interactionAttributes(r, node, ctx, attributes)
  const mark = r.marks(ctx, node.id)
  Object.assign(attributes, mark)

  const events = node.events?.length ? resolveEvents(r, node, ctx) : undefined
  const inner: Ctx = { ...ctx, place: placeInside(ctx.place, node, 'children') }
  const element: TemplateElement = {
    kind: 'element',
    tag: node.tag,
    attributes,
    children: isVoid(node.tag) ? [] : r.resolveNodes(node.children ?? [], inner),
    ...(live.length ? { live } : {}),
    ...(events?.length ? { events } : {})
  }
  return picture.length ? [pictureOf(r, element, picture, mark)] : [element]
}
