import { decodeCharacterReference } from '@shadestack/tree'
import { LEGACY_REFERENCES, NAMED_REFERENCES } from './entities.ts'

/*
 * A small HTML tokenizer for the embed sanitiser (sanitize.ts) and the conformance suite's normaliser. It reads HTML
 * the way the HTML standard's tokenizer does where that matters for safety: tag and attribute names end where a
 * browser ends them, `<!--…-->`, `<!…>` and `<?…>` are comments, attribute values may be quoted either way or not at
 * all, character references are decoded, and the raw text elements (`script`, `style`, `textarea`, `title`, `xmp`,
 * `iframe`, `noembed`, `noframes`, `noscript`, `plaintext`) run to their own end tag without any markup inside.
 *
 * It never builds HTML: the sanitiser builds elements from its tokens and the writer escapes everything again, so a
 * difference between this tokenizer and a browser can only change what is kept, never let markup through.
 */

export type Token
  = | { type: 'text', text: string }
    | { type: 'start', name: string, attributes: [string, string][], selfClosing: boolean }
    | { type: 'end', name: string }

/** Elements whose content is text up to their own end tag. */
const RAW_TEXT = new Set(['script', 'style', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'textarea', 'title'])
const WHITESPACE = /[\t\n\f\r ]/

const REFERENCE = /&(?:#[xX]([0-9a-fA-F]+);?|#([0-9]+);?|([A-Za-z][A-Za-z0-9]*)(;?))/g

/**
 * Character references decoded once, as a browser decodes text, or with `attribute` an attribute value: a name in
 * `NAMED_REFERENCES` with its `;`, or the longest legacy name it starts with without one (`&copy2026`: ©2026), except
 * in an attribute value where a letter, digit or `=` follows (`?a=1&copy=2` stays).
 */
export function decodeEntities(text: string, attribute = false): string {
  if (!text.includes('&')) return text
  return text.replace(REFERENCE, (whole: string, hex: string | undefined, decimal: string | undefined, name: string | undefined, semicolon: string, at: number) => {
    if (hex) return decodeCharacterReference(hex, 16)
    if (decimal) return decodeCharacterReference(decimal, 10)
    if (!name) return whole
    if (semicolon && Object.hasOwn(NAMED_REFERENCES, name)) return NAMED_REFERENCES[name]!
    let legacy = name.length
    while (legacy > 1 && !LEGACY_REFERENCES.has(name.slice(0, legacy))) legacy--
    if (legacy < 2) return whole
    const next = legacy < name.length ? name[legacy] : semicolon || text[at + whole.length]
    if (attribute && next !== undefined && /[A-Za-z0-9=]/.test(next)) return whole
    return NAMED_REFERENCES[name.slice(0, legacy)]! + name.slice(legacy) + semicolon
  })
}

const isLetter = (char: string | undefined) => char !== undefined && /[A-Za-z]/.test(char)

/**
 * Where a `<` at `at` that opens a comment, a doctype, CDATA, a processing instruction or an end tag with no name
 * ends (up to the next `-->` or `>`, never output), or `undefined` when it opens none of these.
 */
function skipMarkup(html: string, at: number): number | undefined {
  const after = html[at + 1]
  if (html.startsWith('<!--', at)) {
    const end = html.indexOf('-->', at + 4)
    return end === -1 ? html.length : end + 3
  }
  if (after === '!' || after === '?' || (after === '/' && !isLetter(html[at + 2]) && html[at + 2] !== '>')) {
    const end = html.indexOf('>', at + 2)
    return end === -1 ? html.length : end + 1
  }
  if (after === '/' && html[at + 2] === '>') return at + 3
  return undefined
}

/** An attribute's value from `look`, after its `=`: quoted either way, or unquoted up to whitespace or `>`. */
function readValue(html: string, look: number): { value: string, cursor: number } {
  const quote = html[look]
  if (quote === '"' || quote === '\'') {
    const end = html.indexOf(quote, look + 1)
    return { value: html.slice(look + 1, end === -1 ? html.length : end), cursor: end === -1 ? html.length : end + 1 }
  }
  const start = look
  while (look < html.length && !WHITESPACE.test(html[look]!) && html[look] !== '>') look++
  return { value: html.slice(start, look), cursor: look }
}

/** One attribute at `cursor`: its lower-cased name and raw value, and where the next one starts. */
function readAttribute(html: string, cursor: number): { name: string, value: string, cursor: number } {
  const attributeStart = cursor
  // A name's first character may be `=`; after it, a name runs to whitespace, `/`, `>` or `=`.
  cursor++
  while (cursor < html.length && !WHITESPACE.test(html[cursor]!) && !'/>='.includes(html[cursor]!)) cursor++
  const name = html.slice(attributeStart, cursor).toLowerCase()
  let look = cursor
  while (look < html.length && WHITESPACE.test(html[look]!)) look++
  if (html[look] !== '=') return { name, value: '', cursor }
  look++
  while (look < html.length && WHITESPACE.test(html[look]!)) look++
  return { name, ...readValue(html, look) }
}

/** A tag whose name starts at `nameStart`: its name, attributes and `/>`, and where it ends (after the `>`). */
function readTag(html: string, nameStart: number): { name: string, attributes: [string, string][], selfClosing: boolean, end: number } {
  let cursor = nameStart
  while (cursor < html.length && !WHITESPACE.test(html[cursor]!) && html[cursor] !== '/' && html[cursor] !== '>') cursor++
  const name = html.slice(nameStart, cursor).toLowerCase()
  const attributes: [string, string][] = []
  let selfClosing = false
  // Attributes, as the standard's "before attribute name" and following states read them.
  while (cursor < html.length && html[cursor] !== '>') {
    const current = html[cursor]!
    if (WHITESPACE.test(current)) {
      cursor++
      continue
    }
    if (current === '/') {
      selfClosing = html[cursor + 1] === '>'
      cursor++
      continue
    }
    const attribute = readAttribute(html, cursor)
    cursor = attribute.cursor
    // The first of an attribute given twice counts, as in browsers.
    if (!attributes.some(([existing]) => existing === attribute.name)) attributes.push([attribute.name, decodeEntities(attribute.value, true)])
  }
  return { name, attributes, selfClosing, end: cursor + 1 }
}

/**
 * The text that follows the start tag `name` (ending at `at`) when it is not markup: all of it after `plaintext`, or
 * the raw text of an element in `RAW_TEXT` up to its end tag, and where reading goes on. Any other tag has none.
 */
function readRawText(html: string, name: string, at: number): { text: string | undefined, at: number } {
  if (name === 'plaintext') return { text: html.slice(at), at: html.length }
  if (!RAW_TEXT.has(name)) return { text: undefined, at }
  // Also when written `<script/>`: browsers ignore the slash on an element that is not void.
  // Raw text up to `</name` followed by whitespace, `/` or `>`, as browsers end it.
  const pattern = new RegExp(`</${name}[\\t\\n\\f\\r />]`, 'ig')
  pattern.lastIndex = at
  const end = pattern.exec(html)
  const stop = end ? end.index : html.length
  if (stop <= at) return { text: undefined, at: stop }
  return { text: name === 'textarea' || name === 'title' ? decodeEntities(html.slice(at, stop)) : html.slice(at, stop), at: stop }
}

/** The tokens of `html`, comments and doctypes left out. Linear in its length. */
export function tokenize(html: string): Token[] {
  const tokens: Token[] = []
  let text = ''
  let at = 0
  const flush = () => {
    if (text) tokens.push({ type: 'text', text: decodeEntities(text) })
    text = ''
  }

  while (at < html.length) {
    if (html[at] !== '<') {
      const next = html.indexOf('<', at)
      text += next === -1 ? html.slice(at) : html.slice(at, next)
      at = next === -1 ? html.length : next
      continue
    }
    const skipped = skipMarkup(html, at)
    if (skipped !== undefined) {
      at = skipped
      continue
    }
    const closing = html[at + 1] === '/'
    const nameStart = at + (closing ? 2 : 1)
    if (!isLetter(html[nameStart])) {
      // A `<` that opens nothing is text.
      text += '<'
      at++
      continue
    }
    flush()
    const tag = readTag(html, nameStart)
    at = tag.end
    if (closing) {
      tokens.push({ type: 'end', name: tag.name })
      continue
    }
    tokens.push({ type: 'start', name: tag.name, attributes: tag.attributes, selfClosing: tag.selfClosing })
    const raw = readRawText(html, tag.name, at)
    if (raw.text !== undefined) tokens.push({ type: 'text', text: raw.text })
    at = raw.at
  }
  flush()
  return tokens
}
