import { describe, expect, it } from 'vitest'
import type { ComponentInterface, TreeNode } from '@shadestack/tree'
import { localStyleKey } from '@shadestack/styles'
import { RENDER_LIMITS } from '../src/limits.ts'
import { pageHtml } from '../src/page.ts'
import { cacheHeaders, renderServerIsland, resolvePage, serverIslandPayload, type LibraryComponent, type RenderInput } from '../src/resolve.ts'
import { CONFORMANCE_WORDS } from '../src/conformance/fixtures.ts'
import type { ResolvedServerIsland } from '../src/resolved.ts'
import { bound, el, ex, lit, text, tree } from '../src/test-helpers.ts'
import { WIDGETS } from '../src/widgets.ts'

// The site data's words (German, as a `de.json` in core gives them): the widgets say only what they are given.
const render = (nodes: TreeNode[], input: Partial<RenderInput> = {}) => resolvePage({ tree: tree(...nodes), locale: 'en', words: CONFORMANCE_WORDS, ...input })
const html = (nodes: TreeNode[], input: Partial<RenderInput> = {}) => pageHtml(render(nodes, input))
const codes = (nodes: TreeNode[], input: Partial<RenderInput> = {}) => render(nodes, input).issues.map(issue => issue.code)

const entry = { title: 'Sky <days>', url: 'javascript:alert(1)', link: 'https://example.com/a', products: [{ id: 'p1', name: 'Rope' }, { id: 'p2', name: 'Sail' }], secret: 'never shown', count: 3 }

describe('the page as data (editor plan C5c)', () => {
  it('gives bindings page, also inside components and client islands', () => {
    const languages = [{ code: 'nl', name: 'Nederlands', url: '/over', current: true }, { code: 'en', name: 'English', url: '/en/about', current: false }]
    const each = { id: 'e', type: 'each', source: bound('page.languages'), item: 'language', key: ex('language.code'), children: [el('a', 'a', { href: bound('language.url'), hreflang: bound('language.code') }, [text('t', bound('language.name'))])] } as TreeNode
    const switcher: LibraryComponent = { interface: { props: {}, slots: {} }, tree: tree(el('n', 'nav', {}, [each])) }
    const page = { languages }
    const result = resolvePage({ tree: tree({ id: 'i', type: 'component', component: 'switcher' } as TreeNode, { id: 'ci', type: 'island', render: 'client', children: [{ ...each, id: 'e2' }] } as TreeNode), components: { switcher }, page, locale: 'nl' })
    expect(result.issues).toEqual([])
    const html = pageHtml(result)
    expect(html).toContain('<nav><a href="/over" hreflang="nl">Nederlands</a><a href="/en/about" hreflang="en">English</a></nav>')
    expect(html.match(/hreflang="en"/g)).toHaveLength(2)
    // A bound language is a language code, or the attribute is left out.
    const odd = resolvePage({ tree: tree(each), page: { languages: [{ code: 'en" onclick="x', name: 'English', url: '/en', current: false }] }, locale: 'nl' })
    expect(pageHtml(odd)).toBe('<a href="/en">English</a>')
    expect(odd.issues.map(issue => issue.place)).toEqual(['attributes.hreflang'])
  })

  it('resolves a link to a page by id to its address in the page\'s language, and leaves out one without an address', () => {
    const id = '0b8f6a1e-2c4d-4e5f-8a9b-1c2d3e4f5a6b'
    const addresses: Record<string, Record<string, string>> = { nl: { [id]: '/over' }, en: { [id]: '/en/about' } }
    const link = el('a', 'a', { href: { kind: 'entry', collection: 'pages', id } }, [text('t', 'About')])
    const linked = (locale: string) => render([link], { locale, defaultLocale: 'en', links: to => addresses[locale]![to.id] })
    expect(pageHtml(linked('nl'))).toBe('<a href="/over">About</a>')
    expect(pageHtml(linked('en'))).toBe('<a href="/en/about">About</a>')
    expect(html([el('a', 'a', { href: { kind: 'entry', collection: 'pages', id, anchor: 'team' } }, [text('t', 'Team')])], { links: to => `/over${to.anchor ? `#${to.anchor}` : ''}` })).toBe('<a href="/over#team">Team</a>')
    // Deleted or not published in this language: the link is left without its address, and reported.
    const gone = render([link], { locale: 'de', defaultLocale: 'en', links: () => undefined })
    expect(pageHtml(gone)).toBe('<a>About</a>')
    expect(gone.issues).toEqual([{ code: 'expression', nodeId: 'a', place: 'attributes.href', error: 'data' }])
  })

  it('binds aria-current to one of its values, and leaves out any other', () => {
    const item = (current: boolean) => el(`a-${current}`, 'a', { 'href': '/x', 'aria-current': bound('entry.current ? \'page\' : null') }, [text(`t-${current}`, 'X')])
    expect(html([item(true)], { entry: { current: true } })).toBe('<a href="/x" aria-current="page">X</a>')
    expect(html([item(false)], { entry: { current: false } })).toBe('<a href="/x">X</a>')
    const odd = render([el('a', 'a', { 'href': '/x', 'aria-current': bound('entry.title') }, [text('t', 'X')])], { entry })
    expect(pageHtml(odd)).toBe('<a href="/x">X</a>')
    expect(odd.issues.map(issue => issue.place)).toEqual(['attributes.aria-current'])
    // A live region's role is written as it is.
    expect(html([el('o', 'p', { role: 'status' }, [text('s', 'Sent')])])).toBe('<p role="status">Sent</p>')
  })

  it('names a control from a binding only when the name is key-shaped and none of the form\'s own, and leaves any other out', () => {
    const control = (name: string) => render([el('f', 'form', {}, [el('i', 'input', { name: bound('entry.key') })])], { entry: { key: name } })
    expect(pageHtml(control('e-mail'))).toBe('<form><input name="e-mail"></form>')
    // DOM clobbering: a control named action or submit would shadow the form's own; left out, so it sends nothing.
    for (const name of ['action', 'submit', 'Has Space']) {
      const shown = control(name)
      expect(pageHtml(shown)).toBe('<form><input></form>')
      expect(shown.issues.map(issue => issue.place)).toEqual(['attributes.name'])
    }
  })

  it('gives page.language, the locale the page is rendered in, whatever the frontend passes', () => {
    expect(html([text('t', bound('page.language'))], { locale: 'nl' })).toBe('nl')
    expect(html([text('t', bound('page.language'))], { locale: 'en', page: { language: 'de', languages: [] } })).toBe('en')
  })
})

describe('resolvePage: text and elements', () => {
  it('writes text as text, in the page\'s language with the default as fallback', () => {
    expect(html([el('h', 'h1', {}, [text('t', { en: 'Hello <b>&', nl: 'Hallo' })])])).toBe('<h1>Hello &lt;b&gt;&amp;</h1>')
    expect(html([el('h', 'h1', {}, [text('t', { en: 'Hello', nl: 'Hallo' })])], { locale: 'nl' })).toBe('<h1>Hallo</h1>')
    expect(html([el('h', 'h1', {}, [text('t', { nl: 'Hallo' })])], { locale: 'de', defaultLocale: 'nl' })).toBe('<h1>Hallo</h1>')
  })

  it('evaluates bindings with the interpreter, and shows nothing for one that fails', () => {
    expect(html([el('h', 'h1', {}, [text('t', bound('entry.title'))])], { entry })).toBe('<h1>Sky &lt;days&gt;</h1>')
    expect(html([el('p', 'p', {}, [text('t', bound('upper(entry.title)'))])], { entry })).toBe('<p>SKY &lt;DAYS&gt;</p>')
    const result = render([el('p', 'p', {}, [text('t', bound('entry.count + entry.title'))])], { entry })
    expect(pageHtml(result)).toBe('<p></p>')
    expect(result.issues).toEqual([{ code: 'expression', nodeId: 't', place: 'value', error: 'type' }])
  })

  it('reports failures without the data\'s values', () => {
    const result = render([el('p', 'p', {}, [text('t', bound('entry.secret + 1'))])], { entry })
    expect(JSON.stringify(result.issues)).not.toContain('never shown')
  })

  it('writes attributes checked against their spec, class ids and local styles', () => {
    const out = render([el('a', 'a', { href: '/over', title: { en: 'About "us"' }, target: '_blank' }, [text('t', 'About')], { classes: ['button', 'large'] })], { localStyles: { page: { a: {} } } })
    expect(pageHtml(out)).toBe('<a href="/over" title="About &quot;us&quot;" target="_blank" class="button large" data-s="zw7mnq:a">About</a>')
    expect(out.classes).toEqual(['button', 'large'])
    expect(out.localStyles).toEqual([localStyleKey('page', 'a')])
  })

  it('refuses tags and attributes off the allow-lists, also in a tree that skipped the save gate', () => {
    const crafted = [
      { id: 's', type: 'element', tag: 'script', children: [text('t', 'alert(1)')] },
      { id: 'i', type: 'element', tag: 'iframe', attributes: { src: lit('https://evil.example') } },
      { id: 'p', type: 'element', tag: 'p', attributes: { onclick: lit('alert(1)'), style: lit('color:red'), srcdoc: lit('<script>') }, children: [text('t2', 'ok')] }
    ] as TreeNode[]
    const result = render(crafted)
    expect(pageHtml(result)).toBe('<p>ok</p>')
    expect(result.issues.map(issue => [issue.code, issue.place ?? issue.nodeId])).toEqual([['tag', 's'], ['tag', 'i'], ['attribute', 'attributes.onclick'], ['attribute', 'attributes.style'], ['attribute', 'attributes.srcdoc']])
  })
})

describe('resolvePage: URLs (every URL place through the runtime\'s url)', () => {
  it('refuses a bound javascript: href, writing the element without it', () => {
    const result = render([el('a', 'a', { href: bound('entry.url') }, [text('t', 'x')])], { entry })
    expect(pageHtml(result)).toBe('<a>x</a>')
    expect(result.issues).toEqual([{ code: 'expression', nodeId: 'a', place: 'attributes.href', error: 'url' }])
    expect(html([el('a', 'a', { href: bound('entry.link') }, [text('t', 'x')])], { entry })).toBe('<a href="https://example.com/a">x</a>')
  })

  it('refuses script and data URLs written in a stored tree that skipped the save gate', () => {
    for (const href of ['javascript:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,x', 'vbscript:x', '//evil.example']) {
      const result = render([el('a', 'a', { href }, [text('t', 'x')])])
      expect(pageHtml(result), href).toBe('<a>x</a>')
      expect(result.issues[0]?.code, href).toBe('expression')
    }
  })

  it('checks other URL places with their own schemes: media https only, quotations the web', () => {
    expect(html([el('b', 'blockquote', { cite: 'mailto:x@example.com' })])).toBe('<blockquote></blockquote>')
    expect(html([el('v', 'video', { src: 'http://cdn.example/v.mp4' })])).toBe('<video></video>')
    expect(html([el('v', 'video', { src: 'https://cdn.example/v.mp4' })])).toBe('<video src="https://cdn.example/v.mp4"></video>')
  })

  it('resolves media library images and checks their address again', () => {
    const media = (id: string) => id === '11111111-1111-4111-8111-111111111111'
      ? { url: 'https://admin.example/a.jpg', width: 1200, height: 800, alt: 'Sky', variants: [{ url: 'https://admin.example/a-640.webp', width: 640 }, { url: 'javascript:x', width: 1 }] }
      : id === '22222222-2222-4222-8222-222222222222' ? { url: 'javascript:alert(1)' } : undefined
    expect(html([el('i', 'img', { src: { mediaId: '11111111-1111-4111-8111-111111111111' } })], { media }))
      .toBe('<img src="https://admin.example/a.jpg" srcset="https://admin.example/a-640.webp 640w, https://admin.example/a.jpg 1200w" sizes="100vw" width="1200" height="800" alt="Sky" loading="lazy">')
    expect(html([el('i', 'img', { src: { mediaId: '22222222-2222-4222-8222-222222222222' } })], { media })).toBe('<img alt="">')
    expect(html([el('i', 'img', { src: 'data:image/png;base64,AAAA' })])).toBe('<img alt="">')
    expect(html([el('i', 'img', { src: 'https://evil.example/pixel.gif' })])).toBe('<img alt="">')
    // The media library's own address on a developer's machine is http; written in a tree, http is refused.
    const local = () => ({ url: 'http://localhost:3000/uploads/a.jpg', width: 1200, alt: 'Sky', variants: [{ url: 'http://localhost:3000/uploads/a-640.jpg', width: 640 }] })
    expect(html([el('i', 'img', { src: { mediaId: '11111111-1111-4111-8111-111111111111' } })], { media: local })).toContain('src="http://localhost:3000/uploads/a.jpg" srcset="http://localhost:3000/uploads/a-640.jpg 640w, http://localhost:3000/uploads/a.jpg 1200w"')
    expect(html([el('i', 'img', { src: 'http://localhost:3000/uploads/a.jpg' })])).toBe('<img alt="">')
  })

  it('resolves media library video, audio and captions to their address, of the type each place takes', () => {
    const files: Record<string, { url: string, type?: string }> = {
      '11111111-1111-4111-8111-111111111111': { url: 'https://admin.example/intro.mp4', type: 'video/mp4' },
      '22222222-2222-4222-8222-222222222222': { url: 'https://admin.example/intro.vtt', type: 'text/vtt' },
      '33333333-3333-4333-8333-333333333333': { url: 'https://admin.example/poster.jpg', type: 'image/jpeg', width: 1280 } as { url: string, type: string },
      '44444444-4444-4444-8444-444444444444': { url: 'https://admin.example/prijslijst.pdf', type: 'application/pdf' }
    }
    const media = (id: string) => files[id]
    const [video, captions, poster, pdf] = Object.keys(files).map(mediaId => ({ mediaId }))
    // The file's own address, no srcset: a video plays one file, its poster is one picture.
    expect(html([el('v', 'video', { src: video!, poster: poster!, controls: true }, [el('t', 'track', { src: captions!, kind: 'captions', srclang: 'nl' })])], { media }))
      .toBe('<video src="https://admin.example/intro.mp4" poster="https://admin.example/poster.jpg" controls><track src="https://admin.example/intro.vtt" kind="captions" srclang="nl"></video>')
    expect(html([el('a', 'audio', { controls: true }, [el('s', 'source', { src: video! })])], { media })).toBe('<audio controls><source src="https://admin.example/intro.mp4"></audio>')
    // A file of another type is left out and reported: a PDF as a video, a video as captions or as an image.
    const result = render([el('v', 'video', { src: pdf!, poster: video! }, [el('t', 'track', { src: video!, kind: 'captions' })])], { media })
    expect(pageHtml(result)).toBe('<video><track kind="captions"></video>')
    expect(result.issues.map(issue => issue.place)).toEqual(['attributes.src', 'attributes.poster', 'attributes.src'])
    // An address of another host still works for a video; a file no longer in the library is left out.
    expect(html([el('v', 'video', { src: { mediaId: '55555555-5555-4555-8555-555555555555' } })], { media })).toBe('<video></video>')
  })

  it('offers a media library image\'s other formats in a picture, with the sizes the tree gives', () => {
    const PHOTO = '33333333-3333-4333-8333-333333333333'
    const media = (id: string) => id === PHOTO
      ? {
          url: 'https://admin.example/b.jpg',
          type: 'image/jpeg',
          width: 1600,
          alt: 'Bikes',
          variants: [
            { url: 'https://admin.example/b-800.jpg', width: 800, type: 'image/jpeg' },
            { url: 'https://admin.example/b-800.webp', width: 800, type: 'image/webp' },
            { url: 'https://admin.example/b-800.avif', width: 800, type: 'image/avif' },
            { url: 'javascript:alert(1)', width: 400, type: 'image/avif' },
            { url: 'https://admin.example/b-400.x', width: 400, type: 'text/html' }
          ]
        }
      : undefined
    expect(html([el('i', 'img', { src: { mediaId: PHOTO }, sizes: '(min-width: 60rem) 50vw, 100vw' })], { media })).toBe(
      '<picture><source type="image/avif" srcset="https://admin.example/b-800.avif 800w" sizes="(min-width: 60rem) 50vw, 100vw">'
      + '<source type="image/webp" srcset="https://admin.example/b-800.webp 800w" sizes="(min-width: 60rem) 50vw, 100vw">'
      + '<img src="https://admin.example/b.jpg" sizes="(min-width: 60rem) 50vw, 100vw" srcset="https://admin.example/b-800.jpg 800w, https://admin.example/b.jpg 1600w" width="1600" alt="Bikes" loading="lazy"></picture>'
    )
    // In edit mode the picture carries its image's markers too.
    expect(html([el('i', 'img', { src: { mediaId: PHOTO } })], { media, edit: true })).toMatch(/^<picture data-shade-node="i"><source [^>]+><source [^>]+><img [^>]*data-shade-node="i"/)
  })

  it('requires alt text, and an empty one marks an image as decorative', () => {
    const decorative = render([el('i', 'img', { src: '/uploads/line.png', alt: { en: '' } })])
    expect(pageHtml(decorative)).toBe('<img src="/uploads/line.png" alt="">')
    expect(decorative.issues).toEqual([])
    // Without alt text (none written, none in the media library): written as decorative, never its file name read out, and reported.
    const missing = render([el('i', 'img', { src: '/uploads/chart.png' })])
    expect(pageHtml(missing)).toBe('<img src="/uploads/chart.png" alt="">')
    expect(missing.issues).toEqual([{ code: 'attribute', nodeId: 'i', place: 'attributes.alt', reason: 'An image needs alt text, or an empty one when it is decorative' }])
  })

  it('leaves out an attribute that fails, and reports why', () => {
    const cases: [string, ReturnType<typeof el>, string, object][] = [
      // A binding on an attribute that takes a literal only (an enum that is not marked bindable).
      ['a binding on a literal-only attribute', el('a', 'a', { href: '/over', target: bound('entry.link') }, [text('t', 'x')]), '<a href="/over">x</a>', { code: 'attribute', nodeId: 'a', place: 'attributes.target', reason: 'target takes a literal only' }],
      // A binding that does not resolve.
      ['a binding that fails', el('a', 'a', { title: bound('entry.count + entry.title'), href: '/over' }, [text('t', 'x')]), '<a href="/over">x</a>', { code: 'expression', nodeId: 'a', place: 'attributes.title', error: 'type' }],
      // A literal the spec refuses, in a tree that skipped the save gate: a type error, where an address is a url error.
      ['a literal the spec refuses', el('a', 'a', { target: 'elsewhere', href: '/over' }, [text('t', 'x')]), '<a href="/over">x</a>', { code: 'expression', nodeId: 'a', place: 'attributes.target', error: 'type' }]
    ]
    for (const [name, node, expected, issue] of cases) {
      const result = render([node], { entry })
      expect(pageHtml(result), name).toBe(expected)
      expect(result.issues, name).toEqual([issue])
    }
  })

  describe('a media library image, beside what the tree gives', () => {
    const PHOTO = '33333333-3333-4333-8333-333333333333'
    const file = { url: 'https://admin.example/b.jpg', type: 'image/jpeg', width: 1600, height: 900, alt: 'Bikes' }
    const variants = [{ url: 'https://admin.example/b-800.jpg', width: 800, type: 'image/jpeg' }, { url: 'https://admin.example/b-800.webp', width: 800, type: 'image/webp' }]
    const withFile = (media: object, attributes: Record<string, string | number | { en: string }>) => html([el('i', 'img', { src: { mediaId: PHOTO }, ...attributes })], { media: () => media as never })
    const cases: [string, object, Record<string, string | number | { en: string }>, string][] = [
      // The tree's own width, height, alt text and loading win over the file's, in the order they were written.
      ['the tree gives its own', { ...file, variants }, { width: 300, height: 200, alt: { en: 'Own' }, loading: 'eager' },
        '<picture><source type="image/webp" srcset="https://admin.example/b-800.webp 800w" sizes="100vw"><img src="https://admin.example/b.jpg" width="300" height="200" alt="Own" loading="eager" srcset="https://admin.example/b-800.jpg 800w, https://admin.example/b.jpg 1600w" sizes="100vw"></picture>'],
      // No size of the file's own format: no srcset and no sizes, and the picture's sources say 100vw.
      ['only another format has sizes', { ...file, variants: [variants[1]] }, {},
        '<picture><source type="image/webp" srcset="https://admin.example/b-800.webp 800w" sizes="100vw"><img src="https://admin.example/b.jpg" width="1600" height="900" alt="Bikes" loading="lazy"></picture>'],
      // No variants at all: the file's address, dimensions and alt text.
      ['no variants', file, {},
        '<img src="https://admin.example/b.jpg" width="1600" height="900" alt="Bikes" loading="lazy">']
    ]
    for (const [name, media, attributes, expected] of cases) {
      it(name, () => {
        expect(withFile(media, attributes)).toBe(expected)
      })
    }
  })
})

describe('resolvePage: If and Each', () => {
  it('removes the branch that doesn\'t hold: it is not in the page at all', () => {
    const nodes = [{ id: 'if', type: 'if', condition: bound('entry.count > 5'), then: [el('s', 'p', {}, [text('t', 'Members only: the code is 1234')])], else: [el('o', 'p', {}, [text('u', 'Sign up')])] }] as TreeNode[]
    const out = html(nodes, { entry })
    expect(out).toBe('<p>Sign up</p>')
    expect(out).not.toContain('1234')
    expect(codes([{ ...nodes[0], condition: bound('entry.title') } as TreeNode], { entry })).toEqual(['expression'])
  })

  it('repeats an Each\'s children for each item, with its key and index, and shows empty without items', () => {
    const each = (source: unknown): TreeNode => ({ id: 'e', type: 'each', source, item: 'product', index: 'position', key: ex('product.id'), children: [el('li', 'li', {}, [text('t', bound('product.name'))])], empty: [el('none', 'li', {}, [text('n', 'Nothing yet')])] } as TreeNode)
    expect(html([el('ul', 'ul', {}, [each(bound('entry.products'))])], { entry })).toBe('<ul><li>Rope</li><li>Sail</li></ul>')
    expect(html([el('ul', 'ul', {}, [each(bound('slice(entry.products, 0, 0)'))])], { entry })).toBe('<ul><li>Nothing yet</li></ul>')
    const source = { source: 'collection:posts', parameters: { limit: 2 } }
    const sources = (literal: { source: string }) => literal.source === 'collection:posts' ? [{ id: 'a', name: 'First' }] : undefined
    expect(html([el('ul', 'ul', {}, [each(lit(source))])], { sources })).toBe('<ul><li>First</li></ul>')
    // A source that is gone gives no items.
    expect(html([el('ul', 'ul', {}, [each(lit({ source: 'collection:gone' }))])], { sources })).toBe('<ul><li>Nothing yet</li></ul>')
  })

  it('refuses a loop past its limit rather than rendering part of it', () => {
    const items = Array.from({ length: RENDER_LIMITS.items + 1 }, (_, index) => ({ id: String(index), name: 'x' }))
    const nodes = [{ id: 'e', type: 'each', source: bound('entry.products'), item: 'product', key: ex('product.id'), children: [text('t', bound('product.name'))] }] as TreeNode[]
    const result = render(nodes, { entry: { products: items } })
    expect(result.nodes).toEqual([])
    expect(result.issues.map(issue => issue.code)).toEqual(['too-large'])
  })

  it('stops a render that resolves to too many nodes, and shows none of it', () => {
    const items = Array.from({ length: 900 }, (_, index) => ({ id: String(index) }))
    const inner = { id: 'e2', type: 'each', source: bound('entry.products'), item: 'b', key: ex('b.id'), children: [text('t', 'x')] }
    const nodes = [{ id: 'e', type: 'each', source: bound('entry.products'), item: 'a', key: ex('a.id'), children: [inner] }] as TreeNode[]
    const result = render(nodes, { entry: { products: items } })
    expect(result.nodes).toEqual([])
    expect(result.issues).toEqual([{ code: 'too-large', reason: `The page resolves to more than ${RENDER_LIMITS.nodes} nodes` }])
  })
})

const card: LibraryComponent = {
  interface: {
    props: { title: { type: 'text', required: true }, tone: { type: 'choice', choices: ['plain', 'loud'] }, count: { type: 'number' } },
    slots: { body: {}, footer: {} },
    variants: ['plain', 'raised'],
    root: 'article'
  },
  tree: tree(el('c-root', 'article', {}, [
    el('c-h', 'h2', {}, [text('c-t', bound('props.title'))]),
    { id: 'c-body', type: 'slot', name: 'body' },
    el('c-f', 'footer', {}, [{ id: 'c-footer', type: 'slot', name: 'footer', fallback: [text('c-fb', 'No footer')] }])
  ], { classes: ['card'] })),
  treeId: 'card-tree',
  defaults: { title: { en: 'Untitled' } },
  variants: { raised: { classes: ['card--raised'] }, plain: {} },
  defaultVariant: 'plain'
}

describe('resolvePage: components', () => {
  const instance = (props: Record<string, unknown> = {}, slots: Record<string, TreeNode[]> = {}, extra: Record<string, unknown> = {}): TreeNode => ({ id: 'i1', type: 'component', component: 'card', props, slots, ...extra } as TreeNode)

  it('renders the component\'s tree with its properties, defaults, slots, fallbacks and variant classes', () => {
    const components = { card }
    expect(html([instance({ title: lit({ en: 'Rope' }) }, { body: [el('p', 'p', {}, [text('t', 'Strong')])] })], { components }))
      .toBe('<article class="card"><h2>Rope</h2><p>Strong</p><footer>No footer</footer></article>')
    expect(html([instance({}, {}, { variant: 'raised', classes: ['wide'] })], { components }))
      .toBe('<article class="card card--raised wide"><h2>Untitled</h2><footer>No footer</footer></article>')
  })

  it('previews a component alone: its properties from what the editor gives, the fallbacks of its slots, never itself (C5)', () => {
    const own = card.tree as { nodes: TreeNode[] }
    expect(html(own.nodes, { component: { name: 'card', props: { title: 'Sample' } }, treeId: 'component:card' })).toBe('<article class="card"><h2>Sample</h2><footer>No footer</footer></article>')
    const result = render([{ id: 'self', type: 'component', component: 'card' } as TreeNode], { components: { card }, component: { name: 'card', props: {} } })
    expect(result.issues.map(issue => issue.code)).toEqual(['recursion'])
  })

  it('reads slot content in the scope it was written in, the loop around the instance included', () => {
    const each = { id: 'e', type: 'each', source: bound('entry.products'), item: 'product', key: ex('product.id'), children: [instance({ title: bound('product.name') }, { body: [text('t', bound('product.id'))] })] }
    expect(html([each as TreeNode], { components: { card }, entry })).toBe('<article class="card"><h2>Rope</h2>p1<footer>No footer</footer></article><article class="card"><h2>Sail</h2>p2<footer>No footer</footer></article>')
  })

  it('refuses a component that places itself, and components nested past the limit', () => {
    const loop: LibraryComponent = { interface: { props: {}, slots: {} }, tree: tree(el('x', 'div', {}, [{ id: 'again', type: 'component', component: 'loop' } as TreeNode])) }
    const result = render([{ id: 'i', type: 'component', component: 'loop' } as TreeNode], { components: { loop } })
    expect(pageHtml(result)).toBe('<div></div>')
    expect(result.issues).toEqual([{ code: 'recursion', nodeId: 'again', instance: 'i', reason: 'loop places itself' }])
    // Two that place each other.
    const a: LibraryComponent = { interface: { props: {}, slots: {} }, tree: tree({ id: 'b', type: 'component', component: 'b' } as TreeNode) }
    const b: LibraryComponent = { interface: { props: {}, slots: {} }, tree: tree({ id: 'a', type: 'component', component: 'a' } as TreeNode) }
    expect(codes([{ id: 'i', type: 'component', component: 'a' } as TreeNode], { components: { a, b } })).toEqual(['recursion'])
    // A chain deeper than the limit.
    const chain: Record<string, LibraryComponent> = {}
    for (let index = 0; index <= RENDER_LIMITS.instances + 1; index++) chain[`c${index}`] = { interface: { props: {}, slots: {} }, tree: tree({ id: `n${index}`, type: 'component', component: `c${index + 1}` } as TreeNode) }
    expect(codes([{ id: 'i', type: 'component', component: 'c0' } as TreeNode], { components: chain })).toEqual(['too-deep'])
  })

  it('refuses unknown components, properties and variants, and literals of the wrong type', () => {
    expect(codes([{ id: 'i', type: 'component', component: 'nope' } as TreeNode], { components: { card } })).toEqual(['component'])
    expect(codes([instance({ colour: lit('red'), count: lit('three') }, {}, { variant: 'huge' })], { components: { card } })).toEqual(['property', 'property', 'property'])
  })

  it('keys local styles of a component\'s nodes by the component\'s tree', () => {
    const result = render([instance()], { components: { card }, localStyles: { 'card-tree': { 'c-h': {} }, 'page': { 'c-h': {} } } })
    expect(result.localStyles).toEqual([localStyleKey('card-tree', 'c-h')])
  })
})

describe('resolvePage: code components (decision website:0002)', () => {
  const hero = (extra: Record<string, unknown> = {}): TreeNode => ({ id: 'h', type: 'component', component: 'hero', props: { title: lit('Sky'), count: bound('entry.count') }, ...extra } as TreeNode)

  it('gives the frontend the node with its properties now, and its slots\' content resolved', () => {
    const result = render([hero({ variant: 'wide', slots: { children: [el('p', 'p', {}, [text('t', bound('entry.title'))])] } })], { codeComponents: ['hero'], entry })
    expect(result.issues).toEqual([])
    expect(result.nodes).toEqual([{
      kind: 'code',
      name: 'hero',
      nodeId: 'h',
      variant: 'wide',
      props: { title: 'Sky', count: 3 },
      slots: { children: [{ kind: 'element', tag: 'p', attributes: {}, children: [{ kind: 'text', text: 'Sky <days>' }] }] },
      attributes: {}
    }])
  })

  it('marks it in edit mode, inside a component instance too', () => {
    expect(render([hero()], { codeComponents: ['hero'], entry, edit: true }).nodes[0]).toMatchObject({ kind: 'code', attributes: { 'data-shade-node': 'h' } })
    const wrapper: LibraryComponent = { interface: { props: {}, slots: {} }, tree: tree(el('w', 'div', {}, [hero()])) }
    const inside = render([{ id: 'i', type: 'component', component: 'wrapper' } as TreeNode], { components: { wrapper }, codeComponents: ['hero'], entry, edit: true })
    expect((inside.nodes[0] as { children: unknown[] }).children[0]).toMatchObject({ kind: 'code', attributes: { 'data-shade-node': 'h', 'data-shade-instance': 'i' } })
  })

  it('refuses one in an island or a loop that changes in the browser, since the frontend renders it on the server', () => {
    const client = { id: 'ci', type: 'island', render: 'client', children: [hero()] } as TreeNode
    expect(codes([client], { codeComponents: ['hero'], entry })).toEqual(['component'])
    const server = { id: 'si', type: 'island', render: 'server', children: [hero()] } as TreeNode
    expect(codes([server], { codeComponents: ['hero'], entry })).toEqual(['component'])
  })

  it('refuses a name both the library and the frontend give, and says a code component takes no classes', () => {
    expect(codes([hero()], { codeComponents: ['hero'], components: { hero: card }, entry })).toEqual(['component'])
    const result = render([hero({ classes: ['wide'] })], { codeComponents: ['hero'], entry })
    expect(result.issues).toEqual([{ code: 'property', nodeId: 'h', place: 'classes', reason: 'hero is a code component, which takes no classes' }])
    expect(result.nodes).toHaveLength(1)
  })

  it('renders nothing for an unknown component, as before, when the frontend doesn\'t name it', () => {
    expect(codes([hero()], { entry })).toEqual(['component'])
  })
})

describe('resolvePage: islands', () => {
  const visitorTree = (): TreeNode[] => [{
    id: 'si',
    type: 'island',
    render: 'server',
    children: [{ id: 'if', type: 'if', condition: bound('visitor.name != null'), then: [el('p', 'p', {}, [text('t', bound('\'Hello \' + visitor.name'))])], else: [el('o', 'p', {}, [text('o', 'Sign in')])] }]
  } as TreeNode]

  it('reads the visitor only inside a server island', () => {
    const result = render([el('p', 'p', {}, [text('t', bound('visitor.name'))])], { visitor: { name: 'Ada' } })
    expect(pageHtml(result)).toBe('<p></p>')
    expect(result.issues).toEqual([{ code: 'expression', nodeId: 't', place: 'value', error: 'unknown-name' }])
  })

  it('renders a server island with the visitor the caller gives', () => {
    expect(html(visitorTree(), { visitor: { name: 'Ada', email: 'ada@example.com' } })).toBe('<shade-island data-shade-island="si"><p>Hello Ada</p></shade-island>')
    expect(html(visitorTree(), { visitor: null })).toBe('<shade-island data-shade-island="si"><p>Sign in</p></shade-island>')
    // Without one, for nobody: never a payload that a framework's page data would send to the browser.
    const result = render(visitorTree())
    expect(pageHtml(result)).toBe('<shade-island data-shade-island="si"><p>Sign in</p></shade-island>')
    expect(JSON.stringify(result)).not.toContain('Hello')
  })

  it('defers a server island when asked, and renders its payload per request with only the fields it reads', () => {
    const result = render(visitorTree(), { serverIslands: 'defer' })
    expect(pageHtml(result)).toBe('<shade-island data-shade-island="si"></shade-island>')
    const island = result.nodes[0] as ResolvedServerIsland
    const payload = serverIslandPayload(result, island.key)!
    expect(payload.visitorFields).toEqual(['name'])
    expect(pageHtml({ nodes: renderServerIsland(payload, { visitor: { name: 'Ada', email: 'ada@example.com' } }).nodes })).toBe('<p>Hello Ada</p>')
    expect(pageHtml({ nodes: renderServerIsland(payload, { visitor: null }).nodes })).toBe('<p>Sign in</p>')
    expect(JSON.stringify(payload)).not.toContain('ada@example.com')
    // Deferred, the page itself holds nothing of the visitor.
    expect(result.personal).toBe(false)
  })

  it('tells a signed-in visitor from nobody with visitor.signedIn, now and deferred', () => {
    const signedIn = (): TreeNode[] => [{ id: 'si', type: 'island', render: 'server', children: [{ id: 'if', type: 'if', condition: bound('visitor.signedIn'), then: [el('p', 'p', {}, [text('t', 'Welcome back')])], else: [el('o', 'p', {}, [text('o', 'Sign in')])] }] } as TreeNode]
    expect(html(signedIn(), { visitor: { name: 'Ada' } })).toContain('Welcome back')
    expect(html(signedIn(), { visitor: null })).toContain('Sign in')
    // Edit mode renders for nobody.
    expect(html(signedIn(), { visitor: { name: 'Ada' }, edit: true })).toContain('Sign in')
    const result = render(signedIn(), { serverIslands: 'defer' })
    const payload = serverIslandPayload(result, (result.nodes[0] as ResolvedServerIsland).key)!
    expect(payload.visitorFields).toEqual(['signedIn'])
    expect(pageHtml({ nodes: renderServerIsland(payload, { visitor: { name: 'Ada' } }).nodes })).toBe('<p>Welcome back</p>')
    expect(pageHtml({ nodes: renderServerIsland(payload, { visitor: null }).nodes })).toBe('<p>Sign in</p>')
  })

  // A payload holds both branches of a condition on the visitor (`Members only…`): a framework's page data (Nuxt's
  // `useAsyncData`, a SvelteKit `load`) serialises what it is given, so the payload is never in the result's data.
  it('keeps a deferred island\'s payload out of the result\'s data, so no serialisation sends it to the browser', () => {
    const secret = [{ id: 'si', type: 'island', render: 'server', children: [{ id: 'if', type: 'if', condition: bound('visitor.name == "admin"'), then: [el('p', 'p', {}, [text('t', 'admin only secret')])], else: [] }] } as TreeNode]
    const result = render(secret, { serverIslands: 'defer' })
    expect(JSON.stringify(result)).not.toContain('admin only secret')
    expect(JSON.stringify(structuredClone(result))).not.toContain('admin only secret')
    expect(serverIslandPayload({ ...result }, 'si')).toBeUndefined()
    expect(serverIslandPayload(structuredClone(result), 'si')).toBeUndefined()
    expect(JSON.stringify(serverIslandPayload(result, 'si'))).toContain('admin only secret')
  })

  it('says when the page is the visitor\'s own, for the cache headers', () => {
    const signedIn = render(visitorTree(), { visitor: { name: 'Ada' } })
    expect(signedIn.personal).toBe(true)
    expect(cacheHeaders(signedIn)).toEqual({ 'cache-control': 'private, no-store' })
    for (const result of [render(visitorTree()), render(visitorTree(), { visitor: { name: 'Ada' }, edit: true }), render([el('p', 'p', {}, [text('t', 'Hi')])], { visitor: { name: 'Ada' } })]) {
      expect(result.personal).toBe(false)
      expect(cacheHeaders(result)).toEqual({})
    }
  })

  const counter = (children: TreeNode[], state: Record<string, unknown> = { count: { type: 'number', initial: lit(0) } }): TreeNode => ({ id: 'ci', type: 'island', render: 'client', state, children } as TreeNode)

  it('renders a client island with its first state, and gives the browser only the fields its live expressions read', () => {
    const button = el('b', 'button', { type: 'button' }, [text('t', bound('entry.title + \': \' + formatNumber(state.count)'))], { events: [{ on: 'click', actions: [{ action: 'setState', state: 'count', value: ex('state.count + entry.count') }] }] })
    const result = render([counter([button, el('p', 'p', {}, [text('s', bound('entry.title'))])])], { entry })
    expect(pageHtml(result)).toBe('<shade-island data-shade-island="ci"><button type="button" data-shade-on="0">Sky &lt;days&gt;: 0</button><p>Sky &lt;days&gt;</p></shade-island>')
    const data = JSON.stringify(result.islands)
    expect(data).not.toContain('never shown')
    expect(data).not.toContain('Rope')
    expect(result.islands[0]?.state).toEqual({ count: 0 })
  })

  it('never gives a client island the visitor', () => {
    const result = render([counter([el('p', 'p', {}, [text('t', bound('visitor.name'))])])], { visitor: { name: 'Ada' } })
    expect(pageHtml(result)).toBe('<shade-island data-shade-island="ci"><p></p></shade-island>')
    expect(JSON.stringify(result.islands)).not.toContain('Ada')
  })

  it('refuses events outside client islands, islands in islands, and state that doesn\'t fit', () => {
    expect(codes([el('b', 'button', {}, [], { events: [{ on: 'click', actions: [{ action: 'toggleState', state: 'open' }] }] })])).toEqual(['event'])
    expect(codes([counter([{ id: 'in', type: 'island', render: 'server', children: [] } as TreeNode])])).toEqual(['island'])
    expect(codes([counter([], { count: { type: 'number', initial: lit('three') } })])).toEqual(['state'])
    expect(codes([counter([el('d', 'div', {}, [], { events: [{ on: 'click', actions: [{ action: 'toggleState', state: 'count' }] }] })])])).toEqual(['event'])
  })

  describe('an event\'s actions, one case per kind', () => {
    const states = {
      count: { type: 'number', initial: lit(0) },
      open: { type: 'boolean', initial: lit(false) },
      note: { type: 'text', initial: lit('') },
      answer: { type: 'answer', route: { plugin: 'wishlist', method: 'GET', route: '/items' }, initial: lit(null) },
      who: { type: 'account', initial: lit(null) },
      heard: { type: 'socket', initial: lit(null) },
      found: { type: 'list', items: 'searchResult', initial: lit([]) }
    }
    const plugin = { plugin: 'wishlist', route: '/items', method: 'GET' }
    const socket = { plugin: 'chat', path: '/room', socket: 'heard' }
    const nothing = ex('nope.value')
    // The island's template holds the events the button kept; none when the handler was refused.
    const resolved = (action: Record<string, unknown>, on = 'click') => {
      const result = render([counter([el('b', 'button', { type: 'button' }, [], { events: [{ on, actions: [action as never] } as never] })], states)], { entry: { bad: { kind: 'url', url: 'javascript:alert(1)' }, good: { kind: 'url', url: '/shop' } } })
      const events = ((result.islands[0]?.template as { events?: { actions: unknown[] }[] }[] | undefined)?.[0]?.events) ?? []
      return { reasons: result.issues.map(issue => issue.reason ?? issue.error), actions: events.flatMap(event => event.actions) }
    }
    const refused = (reason: string) => ({ reasons: [reason], actions: [] })
    const stopped = { reasons: [expect.any(String)], actions: [] }

    it.each<[string, Record<string, unknown>, { reasons: unknown[], actions: unknown[] }]>([
      ['setState on an undeclared state', { action: 'setState', state: 'gone', value: ex('1') }, refused('There is no state gone')],
      ['setState on a route\'s answer', { action: 'setState', state: 'answer', value: ex('1') }, refused('answer keeps a route\'s answer')],
      ['setState on who is signed in', { action: 'setState', state: 'who', value: ex('1') }, refused('who keeps who is signed in')],
      ['setState on what a socket heard', { action: 'setState', state: 'heard', value: ex('1') }, refused('heard keeps what a socket heard')],
      ['setState with a value that gives nothing', { action: 'setState', state: 'count', value: nothing }, stopped],
      ['toggleState on a state that is not on/off', { action: 'toggleState', state: 'count' }, refused('There is no on/off state count')],
      ['toggleState on an undeclared state', { action: 'toggleState', state: 'gone' }, refused('There is no on/off state gone')],
      ['navigate to an expression that gives nothing', { action: 'navigate', to: { kind: 'binding', expression: nothing } }, stopped],
      ['navigate to a link field with an address that is not allowed', { action: 'navigate', to: { kind: 'binding', expression: ex('entry.bad') } }, refused('The address is not allowed')],
      ['copyText with a status that is not a text state', { action: 'copyText', text: ex('1'), status: 'count' }, refused('There is no text state count')],
      ['copyText with a text that gives nothing', { action: 'copyText', text: nothing }, stopped],
      ['searchSite with results that are not a list of search results', { action: 'searchSite', query: ex('1'), results: 'note' }, refused('There is no list of search results note')],
      ['searchSite with undeclared results', { action: 'searchSite', query: ex('1'), results: 'gone' }, refused('There is no list of search results gone')],
      ['searchSite with a query that gives nothing', { action: 'searchSite', query: nothing, results: 'found' }, stopped],
      ['callRoute with an undeclared result', { ...plugin, action: 'callRoute', result: 'gone' }, refused('There is no answer state gone')],
      ['callRoute with a result that is not an answer state', { ...plugin, action: 'callRoute', result: 'note' }, refused('There is no answer state note')],
      ['callRoute with a status that is not a text state', { ...plugin, action: 'callRoute', status: 'count' }, refused('There is no text state count')],
      ['callRoute with a repeat condition that gives nothing', { ...plugin, action: 'callRoute', repeat: { every: 5, while: nothing } }, stopped],
      ['callRoute with a query field that gives nothing', { ...plugin, action: 'callRoute', query: { q: nothing } }, stopped],
      ['callRoute with a body field that gives nothing', { ...plugin, action: 'callRoute', body: { q: nothing } }, stopped],
      ['account with an undeclared status', { action: 'account', step: 'session', status: 'gone' }, refused('There is no text state gone')],
      ['account with a status that is not a text state', { action: 'account', step: 'session', status: 'count' }, refused('There is no text state count')],
      ['account with an account that is not an account state', { action: 'account', step: 'session', status: 'note', account: 'note' }, refused('There is no account state note')],
      ['listenSocket with an undeclared socket', { ...socket, action: 'listenSocket', socket: 'gone' }, refused('There is no socket state gone')],
      ['listenSocket with a socket that is not a socket state', { ...socket, action: 'listenSocket', socket: 'note' }, refused('There is no socket state note')],
      ['listenSocket with a param that gives nothing', { ...socket, action: 'listenSocket', params: { room: nothing } }, stopped],
      ['listenSocket that opens a socket after a message', { ...socket, action: 'listenSocket', then: [{ action: 'listenSocket', ...socket }] }, refused('A socket does not open or send on a socket after a message')],
      ['listenSocket that sends on a socket after a message', { ...socket, action: 'listenSocket', then: [{ action: 'sendSocket', socket: 'heard', type: 'hi' }] }, refused('A socket does not open or send on a socket after a message')],
      ['listenSocket whose next action is refused', { ...socket, action: 'listenSocket', then: [{ action: 'toggleState', state: 'count' }] }, refused('There is no on/off state count')],
      ['listenSocket whose next action gives nothing', { ...socket, action: 'listenSocket', then: [{ action: 'setState', state: 'count', value: nothing }] }, stopped],
      ['sendSocket on a state that is not a socket', { action: 'sendSocket', socket: 'note', type: 'hi' }, refused('There is no socket state note')],
      ['sendSocket on an undeclared state', { action: 'sendSocket', socket: 'gone', type: 'hi' }, refused('There is no socket state gone')],
      ['sendSocket with a data field that gives nothing', { action: 'sendSocket', socket: 'heard', type: 'hi', data: { text: nothing } }, stopped]
    ])('refuses %s', (_name, action, expected) => {
      expect(resolved(action)).toEqual(expected)
    })

    it('keeps what it can run, with the optional parts only when they are given', () => {
      const own = { status: 'note' }
      expect(resolved({ action: 'navigate', to: { kind: 'literal', value: '/shop' } }).actions).toEqual([{ action: 'navigate', to: { value: '/shop' } }])
      expect(resolved({ action: 'navigate', to: { kind: 'binding', expression: ex('entry.good') } }).actions).toEqual([{ action: 'navigate', to: { value: '/shop' } }])
      expect(resolved({ action: 'copyText', text: ex('1'), ...own }).actions).toEqual([{ action: 'copyText', text: { value: 1 }, status: 'note' }])
      expect(resolved({ action: 'copyText', text: ex('1') }).actions).toEqual([{ action: 'copyText', text: { value: 1 } }])
      expect(resolved({ action: 'searchSite', query: ex('1'), results: 'found' }).actions).toEqual([{ action: 'searchSite', query: { value: 1 }, results: 'found' }])
      expect(resolved({ ...plugin, action: 'callRoute', result: 'answer', ...own, query: { q: ex('1') } }).actions).toEqual([{ action: 'callRoute', plugin: 'wishlist', route: '/items', method: 'GET', query: { q: { value: 1 } }, body: {}, result: 'answer', status: 'note' }])
      expect(resolved({ action: 'account', step: 'session', ...own, account: 'who', form: 'login' }).actions).toEqual([{ action: 'account', step: 'session', status: 'note', account: 'who', form: 'login' }])
      expect(resolved({ action: 'account', step: 'session', ...own }).actions).toEqual([{ action: 'account', step: 'session', status: 'note' }])
      expect(resolved({ ...socket, action: 'listenSocket', params: { room: ex('1') }, then: [{ action: 'toggleState', state: 'open' }] }).actions).toEqual([{ action: 'listenSocket', plugin: 'chat', path: '/room', socket: 'heard', params: { room: { value: 1 } }, then: [{ action: 'toggleState', state: 'open' }] }])
      expect(resolved({ ...socket, action: 'listenSocket' }).actions).toEqual([{ action: 'listenSocket', plugin: 'chat', path: '/room', socket: 'heard', params: {}, then: [] }])
      expect(resolved({ action: 'sendSocket', socket: 'heard', type: 'hi', data: { text: ex('1') } }).actions).toEqual([{ action: 'sendSocket', socket: 'heard', type: 'hi', data: { text: { value: 1 } } }])
      expect(resolved({ action: 'sendSocket', socket: 'heard', type: 'hi' }).actions).toEqual([{ action: 'sendSocket', socket: 'heard', type: 'hi', data: {} }])
    })

    it('stops every action of a handler at the first one that is refused', () => {
      const result = render([counter([el('b', 'button', { type: 'button' }, [], { events: [{ on: 'click', actions: [{ action: 'toggleState', state: 'open' }, { action: 'toggleState', state: 'count' }] }] })], states)])
      expect(result.issues.map(issue => issue.reason)).toEqual(['There is no on/off state count'])
      expect(result.issues[0]).toMatchObject({ code: 'event', place: 'events.click' })
    })
  })

  it('refuses a load event that would act in the visitor\'s name', () => {
    const load = (action: Record<string, unknown>) => counter([el('p', 'p', {}, [], { events: [{ on: 'load', actions: [action as never] }] })], { open: { type: 'boolean', initial: lit(false) } })
    expect(codes([load({ action: 'navigate', to: lit('/elsewhere') })])).toEqual(['event'])
    expect(codes([load({ action: 'callRoute', plugin: 'wishlist', route: '/items', method: 'POST' })])).toEqual(['event'])
    expect(codes([load({ action: 'toggleState', state: 'open' })])).toEqual([])
  })
})

describe('resolvePage: embeds, edit mode and limits', () => {
  it('sanitises embeds into elements', () => {
    expect(html([{ id: 'e', type: 'embed', html: '<p class="note">Map<b>!</b></p><iframe src="https://maps.example"></iframe>' } as TreeNode])).toBe('<p class="note">Map<b>!</b></p>')
    // What the tree's first check refuses is refused again.
    expect(codes([{ id: 'e', type: 'embed', html: '<p onclick="x()">x</p>' } as TreeNode])).toEqual(['structure'])
  })

  it('marks every element with its node, instances and local style key in edit mode, and changes nothing else', () => {
    const nodes = [el('s', 'section', {}, [el('h', 'h1', {}, [text('t', 'Hi')]), { id: 'i1', type: 'component', component: 'card' } as TreeNode])]
    const plain = html(nodes, { components: { card } })
    const edit = html(nodes, { components: { card }, edit: true })
    expect(edit.replace(/ data-(s|shade-interaction)="[^"]*"/g, '')).toBe('<section data-shade-node="s"><h1 data-shade-node="h">Hi</h1><article class="card" data-shade-node="c-root" data-shade-instance="i1"><h2 data-shade-node="c-h" data-shade-instance="i1">Untitled</h2><footer data-shade-node="c-f" data-shade-instance="i1">No footer</footer></article></section>')
    expect(edit.replace(/ data-(s|shade-node|shade-instance|shade-interaction)="[^"]*"/g, '')).toBe(plain)
    // Every element can take local styles before they are saved; only those with some count as styled.
    const result = render([el('p', 'p', {}, [text('t', 'Hi')]), el('q', 'p')], { edit: true, localStyles: { page: { q: {} } } })
    expect(pageHtml(result)).toBe('<p data-s="zw7mnq:p" data-shade-interaction="page:p" data-shade-node="p">Hi</p><p data-s="zw7mnq:q" data-shade-interaction="page:q" data-shade-node="q"></p>')
    expect(result.localStyles).toEqual([localStyleKey('page', 'q')])
  })

  it('marks the nodes interactions start from or animate, by their tree, and counts them (C7)', () => {
    const result = render([el('p', 'p', {}, [text('t', 'Hi')]), el('q', 'p')], { interactionNodes: { page: { q: true }, other: { p: true } } })
    expect(pageHtml(result)).toBe('<p>Hi</p><p data-shade-interaction="page:q"></p>')
    expect(result.interactions).toEqual(['page:q'])
    expect(render([el('p', 'p')]).interactions).toEqual([])
  })

  it('refuses a tree that is not a node tree', () => {
    expect(resolvePage({ tree: { version: 2, nodes: [{ id: 'x', type: 'element', tag: 'p', bogus: 1 }] }, locale: 'en' }).issues[0]?.code).toBe('structure')
    expect(resolvePage({ tree: { version: 99, nodes: [] }, locale: 'en' }).issues[0]?.code).toBe('structure')
    expect(resolvePage({ tree: JSON.parse('{"version":2,"nodes":[],"__proto__":{"x":1}}'), locale: 'en' }).issues[0]?.code).toBe('structure')
  })
})

describe('resolvePage: widgets', () => {
  const widget = (id: string, component: string, props: Record<string, unknown> = {}, slots: Record<string, TreeNode[]> = {}): TreeNode => ({ id, type: 'component', component, props, slots } as TreeNode)

  it('gives the tree\'s checks the widgets\' interfaces', () => {
    const interfaces: ComponentInterface[] = Object.values(WIDGETS)
    expect(interfaces.length).toBe(15)
  })

  it('writes a code sample highlighted on the server as text and spans, never in an interactive part (UI review 6c)', () => {
    const written = html([widget('c', 'shade:code', { code: lit({ en: 'const a = "<b>" // hi' }), language: lit('typescript') })])
    expect(written).toMatch(/^<pre class="shade-code-block" data-language="typescript" tabindex="0"><code><span class="shade-token shade-token--keyword">const<\/span> a /)
    expect(written).toContain('<span class="shade-token shade-token--string">"&lt;b&gt;"</span>')
    expect(written).toContain('<span class="shade-token shade-token--comment">// hi</span>')
    expect(written).not.toContain('<b>')
    // Plain text, and a language it doesn't know, stay text.
    expect(html([widget('c', 'shade:code', { code: lit({ en: 'if (a) b' }), language: lit('plain') })])).toBe('<pre class="shade-code-block" data-language="plain" tabindex="0"><code>if (a) b</code></pre>')
    const island = { id: 'ci', type: 'island', render: 'client', state: {}, children: [widget('c', 'shade:code', { code: lit({ en: 'x' }), language: lit('css') })] } as TreeNode
    expect(render([island]).issues.map(issue => issue.reason)).toContain('A code sample can\'t stand in an interactive part')
  })

  it('writes an icon from the icon set on the server, in an interactive part too, and never one it doesn\'t have', () => {
    const result = render([widget('i', 'shade:icon', { name: lit('mail'), label: lit({ en: '"><script>' }) })])
    expect(pageHtml(result)).toContain('role="img" aria-label="&quot;&gt;&lt;script&gt;"')
    expect(pageHtml(result)).not.toContain('<script>')
    expect(codes([widget('i', 'shade:icon', { name: lit('no-such-icon') })])).toEqual(['widget'])
    expect(codes([widget('i', 'shade:icon', { name: lit('../../etc/passwd') })])).toEqual(['widget'])
    // In a client island (UI review 6b): its SVG written on the server into the island's template, nothing reported.
    const island = { id: 'ci', type: 'island', render: 'client', state: {}, children: [widget('i', 'shade:icon', { name: lit('mail') })] } as TreeNode
    const inIsland = render([island])
    expect(inIsland.issues).toEqual([])
    expect(pageHtml(inIsland)).toContain('<shade-icon')
    expect(JSON.stringify(inIsland.islands)).toContain('"kind":"icon","name":"mail"')
    // A name bound to the island's state is not fixed: refused.
    const bound = { id: 'cb', type: 'island', render: 'client', state: { icon: { type: 'text', initial: lit('mail') } }, children: [widget('i', 'shade:icon', { name: { kind: 'binding', expression: { type: 'path', root: 'state', keys: ['icon'] } } })] } as TreeNode
    expect(render([bound]).issues.map(issue => issue.reason)).toContain('An icon\'s properties are fixed when it renders')
  })

  it('puts an instance\'s classes on the widget\'s outermost element, after its own, and counts them', () => {
    const classed = (node: TreeNode, classes: string[]) => ({ ...node, classes }) as TreeNode
    const nav = render([classed(widget('n', 'shade:navigation', {}, { items: [] }), ['site-menu', 'wide'])])
    expect(pageHtml(nav)).toMatch(/^<shade-navigation class="shade-navigation site-menu wide">/)
    expect(nav.classes).toEqual(['site-menu', 'wide'])
    // A widget with no class of its own, and one written as a framework's icon.
    expect(html([classed(widget('y', 'shade:year', {}), ['small'])], { now: new Date('2030-06-01T12:00:00Z') })).toBe('<shade-year class="small">2030</shade-year>')
    expect(html([classed(widget('i', 'shade:icon', { name: lit('mail') }), ['big'])])).toMatch(/^<shade-icon class="big">/)
    expect(html([classed(widget('c', 'shade:code', { code: lit({ en: 'x' }), language: lit('plain') }), ['tight'])])).toMatch(/^<pre class="shade-code-block tight"/)
    // A menu item's on its list item, a tab's on its tab.
    const item = classed(widget('a', 'shade:menu-item', { label: lit({ en: 'A' }), link: lit({ kind: 'url', url: 'https://example.com' }) }), ['entry'])
    expect(html([widget('m', 'shade:menu', { label: lit({ en: 'More' }) }, { items: [item] })])).toContain('<li class="entry">')
    const tab = classed(widget('t', 'shade:tab', { label: lit({ en: 'One' }) }, { content: [] }), ['pill'])
    expect(html([widget('ts', 'shade:tabs', {}, { tabs: [tab] })])).toMatch(/class="shade-tabs__tab pill"/)
  })

  it('puts a widget\'s part classes on those inner elements, after their own, and counts them', () => {
    const withParts = (node: TreeNode, parts: Record<string, string[]>) => ({ ...node, parts }) as TreeNode
    const tab = (id: string, label: string) => widget(id, 'shade:tab', { label: lit({ en: label }) }, { content: [] })
    const tabs = render([withParts(widget('ts', 'shade:tabs', {}, { tabs: [tab('t1', 'One'), { ...tab('t2', 'Two'), classes: ['wide'] } as TreeNode] }), { list: ['strip'], tab: ['pill'], panel: ['sheet'] })])
    const written = pageHtml(tabs)
    expect(written).toContain('class="shade-tabs__list strip"')
    expect(written.match(/class="shade-tabs__tab pill"/g)).toHaveLength(1)
    // A tab's own classes after the part's.
    expect(written).toContain('class="shade-tabs__tab pill wide"')
    expect(written.match(/class="shade-tabs__panel sheet"/g)).toHaveLength(2)
    expect(tabs.classes).toEqual(['pill', 'sheet', 'strip', 'wide'])

    const nav = html([withParts(widget('n', 'shade:navigation', {}, { items: [] }), { toggle: ['round'], nav: ['bar'], content: ['row'] })])
    expect(nav).toContain('class="shade-navigation__toggle round"')
    expect(nav).toContain('class="shade-navigation__nav bar"')
    expect(nav).toContain('class="shade-navigation__content row"')
    const item = widget('a', 'shade:menu-item', { label: lit({ en: 'A' }), link: lit({ kind: 'url', url: 'https://example.com' }) })
    const menu = html([withParts(widget('m', 'shade:menu', { label: lit({ en: 'More' }) }, { items: [item] }), { button: ['globe'], list: ['drop'], item: ['entry'] })])
    expect(menu).toContain('class="shade-menu__button globe"')
    expect(menu).toContain('class="shade-menu__list drop"')
    expect(menu).toContain('class="shade-menu__item entry"')
    expect(html([withParts(widget('s', 'shade:mode-switch', {}), { button: ['round'] })])).toContain('class="shade-mode-switch round"')
    expect(html([withParts(widget('p', 'shade:pause-motion', {}), { button: ['round'] })])).toContain('class="shade-pause-motion round"')
    const disclosure = html([withParts(widget('d', 'shade:disclosure', { summary: lit({ en: 'More' }) }, { content: [] }), { summary: ['head'], content: ['body'] })])
    expect(disclosure).toContain('class="shade-disclosure__summary head"')
    expect(disclosure).toContain('class="shade-disclosure__content body"')
    const dialog = html([withParts(widget('g', 'shade:dialog', { label: lit({ en: 'Open' }), title: lit({ en: 'Title' }) }, { content: [] }), { button: ['b'], dialog: ['d'], title: ['t'], close: ['c'], body: ['y'] })])
    for (const [base, extra] of [['open', 'b'], ['dialog', 'd'], ['title', 't'], ['close', 'c'], ['body', 'y']]) expect(dialog).toContain(`class="shade-dialog__${base} ${extra}"`)
  })

  it('builds a language menu: an icon on its button, its items from a loop over the page\'s languages, each link bound', () => {
    const languages = [{ code: 'en', name: 'English', url: '/about', current: true }, { code: 'nl', name: 'Nederlands', url: '/nl/over', current: false }]
    const item = widget('li1', 'shade:menu-item', { label: bound('language.name'), link: bound('language.url'), language: bound('language.code'), current: bound('language.current') })
    const loop = { id: 'langs', type: 'each', source: bound('page.languages'), item: 'language', key: ex('language.code'), children: [item] } as TreeNode
    const result = render([widget('m', 'shade:menu', { label: lit({ en: 'Language' }), icon: lit('globe') }, { items: [loop] })], { page: { languages } })
    expect(result.issues).toEqual([])
    const written = pageHtml(result)
    expect(written).toMatch(/<button [^>]*class="shade-menu__button"[^>]*><shade-icon><svg [^>]*aria-hidden="true"[^>]*>.*<\/svg><\/shade-icon> Language<\/button>/)
    // Each link in its language (hreflang, lang), the page shown marked as it is (aria-current, the styles' current).
    expect(written).toContain('<a class="shade-menu__item" href="/about" hreflang="en" lang="en" aria-current="page">English</a>')
    expect(written).toContain('<a class="shade-menu__item" href="/nl/over" hreflang="nl" lang="nl">Nederlands</a>')
    // An address the link allow-list refuses is left out, with an issue.
    const refused = render([widget('m', 'shade:menu', { label: lit({ en: 'Language' }) }, { items: [loop] })], { page: { languages: [{ code: 'x', name: 'X', url: 'javascript:alert(1)', current: false }] } })
    expect(refused.issues.map(issue => `${issue.place}: ${issue.reason}`)).toEqual(['props.link: link takes a link', 'props.link: A menu item needs a link that is allowed'])
    expect(pageHtml(refused)).not.toContain('javascript')
    // A language that isn't a language code: the link without it, and an issue.
    const odd = render([widget('m', 'shade:menu', { label: lit({ en: 'Language' }) }, { items: [loop] })], { page: { languages: [{ code: 'en" onclick="x', name: 'E', url: '/e', current: false }] } })
    expect(odd.issues.map(issue => issue.place)).toEqual(['props.language'])
    expect(pageHtml(odd)).toContain('<a class="shade-menu__item" href="/e">E</a>')
  })

  it('draws a menu without an icon it doesn\'t know, and says so', () => {
    const item = widget('a', 'shade:menu-item', { label: lit({ en: 'A' }), link: lit({ kind: 'url', url: 'https://example.com' }) })
    const result = render([widget('m', 'shade:menu', { label: lit({ en: 'More' }), icon: lit('no-such-icon') }, { items: [item] })])
    expect(result.issues).toEqual([expect.objectContaining({ code: 'widget', place: 'props.icon', reason: 'There is no icon "no-such-icon"' })])
    expect(pageHtml(result)).toMatch(/class="shade-menu__button"[^>]*>More<\/button>/)
  })

  it('writes this year in the site\'s time zone, never in an interactive part', () => {
    const year = (timeZone: string) => html([widget('y', 'shade:year', {})], { now: new Date('2030-12-31T23:30:00Z'), timeZone })
    expect(year('UTC')).toBe('<shade-year>2030</shade-year>')
    expect(year('Europe/Amsterdam')).toBe('<shade-year>2031</shade-year>')
    const island = { id: 'ci', type: 'island', render: 'client', state: {}, children: [widget('y', 'shade:year', {})] } as TreeNode
    expect(render([island]).issues.map(issue => issue.reason)).toContain('A year can\'t stand in an interactive part')
  })

  it('writes a mode switch as a button showing the mode, hidden until its script shows it, never in an interactive part', () => {
    // Both modes' icon and word, the dark one hidden; the name's start for the script; no pressed state (UI review 6b).
    const written = html([widget('m', 'shade:mode-switch', {})])
    expect(written).toMatch(/^<shade-mode-switch><button type="button" class="shade-mode-switch" data-label="Farbmodus" hidden><span class="shade-mode-switch__light"><shade-icon><svg [^>]*aria-hidden="true">.*<\/svg><\/shade-icon> Hell<\/span><span class="shade-mode-switch__dark" hidden><shade-icon><svg .*<\/svg><\/shade-icon> Dunkel<\/span><\/button><\/shade-mode-switch>$/)
    expect(written).not.toContain('aria-pressed')
    // Without the site data's words, and none of its own: not rendered, and the issue says why.
    const unworded = render([widget('m', 'shade:mode-switch', {})], { words: undefined })
    expect(pageHtml(unworded)).toBe('')
    expect(unworded.issues.map(issue => issue.reason)).toEqual(['shade:mode-switch needs the site data\'s words'])
    expect(html([widget('m', 'shade:mode-switch', { label: lit({ en: 'Theme' }), light: lit({ en: 'Day' }), dark: lit({ en: 'Night' }) })])).toMatch(/data-label="Theme".* Day<\/span>.* Night<\/span>/)
    const island = { id: 'ci', type: 'island', render: 'client', state: {}, children: [widget('m', 'shade:mode-switch', {})] } as TreeNode
    expect(render([island]).issues.map(issue => issue.reason)).toContain('A mode switch can\'t stand in an interactive part')
  })

  it('writes a pause control as a button hidden until its script shows it, never in an interactive part', () => {
    expect(html([widget('p', 'shade:pause-motion', {})])).toBe('<shade-pause-motion><button type="button" class="shade-pause-motion" aria-pressed="false" hidden>Animationen anhalten</button></shade-pause-motion>')
    expect(render([widget('p', 'shade:pause-motion', {})], { words: undefined }).issues.map(issue => issue.code)).toEqual(['widget'])
    expect(html([widget('p', 'shade:pause-motion', { label: lit({ en: 'Stop' }) })], { words: undefined })).toContain('>Stop</button>')
    expect(html([widget('p', 'shade:pause-motion', { label: lit({ en: 'Stop the motion' }) })])).toContain('>Stop the motion</button>')
    const island = { id: 'ci', type: 'island', render: 'client', state: {}, children: [widget('p', 'shade:pause-motion', {})] } as TreeNode
    expect(render([island]).issues.map(issue => issue.reason)).toContain('A pause control can\'t stand in an interactive part')
  })

  it('writes a password field only in an interactive part, its form posting so no address ever holds it', () => {
    const form = el('f', 'form', {}, [el('p', 'input', { name: 'password', type: 'password' })])
    const island = { id: 'ci', type: 'island', render: 'client', state: {}, children: [form] } as TreeNode
    expect(pageHtml(render([island]))).toContain('<form method="post"><input name="password" type="password"></form>')
    const outside = render([form])
    expect(pageHtml(outside)).toBe('<form method="post"></form>')
    expect(outside.issues.map(issue => issue.reason)).toContain('A password field stands only in an interactive part')
    // A form without a password keeps no method of its own.
    expect(html([el('g', 'form', {}, [el('q', 'input', { name: 'email', type: 'email' })])])).toBe('<form><input name="email" type="email"></form>')
  })

  it('renders a disclosure and an exclusive accordion as details and summary', () => {
    expect(html([widget('d', 'shade:disclosure', { summary: lit({ en: 'More' }) }, { content: [el('p', 'p', {}, [text('t', 'Inside')])] })]))
      .toBe('<details class="shade-disclosure"><summary class="shade-disclosure__summary">More</summary><div class="shade-disclosure__content"><p>Inside</p></div></details>')
    const items = [widget('a', 'shade:disclosure', { summary: lit({ en: 'A' }), open: lit(true) }), widget('b', 'shade:disclosure', { summary: lit({ en: 'B' }) })]
    expect(html([widget('acc', 'shade:accordion', { exclusive: lit(true) }, { items })]))
      .toBe('<div class="shade-accordion"><details class="shade-disclosure" name="shade:page:1" open><summary class="shade-disclosure__summary">A</summary><div class="shade-disclosure__content"></div></details><details class="shade-disclosure" name="shade:page:1"><summary class="shade-disclosure__summary">B</summary><div class="shade-disclosure__content"></div></details></div>')
  })

  // Without the widget script every panel shows and the tab list (whose buttons need the script) is hidden; `shade-tabs` shows the list and hides the other panels.
  it('renders tabs with their roles, states and relations, every panel shown until the script upgrades them', () => {
    const tabs = [widget('t1', 'shade:tab', { label: lit({ en: 'One' }) }, { content: [text('c1', 'First')] }), widget('t2', 'shade:tab', { label: lit({ en: 'Two' }) }, { content: [text('c2', 'Second')] })]
    expect(html([widget('tabs', 'shade:tabs', { label: lit({ en: 'Pick' }) }, { tabs })])).toBe(
      '<shade-tabs class="shade-tabs"><div role="tablist" class="shade-tabs__list" aria-label="Pick" hidden>'
      + '<button type="button" role="tab" id="shade:page:1-tab-1" class="shade-tabs__tab" aria-controls="shade:page:1-panel-1" aria-selected="true" tabindex="0">One</button>'
      + '<button type="button" role="tab" id="shade:page:1-tab-2" class="shade-tabs__tab" aria-controls="shade:page:1-panel-2" aria-selected="false" tabindex="-1">Two</button></div>'
      + '<div role="tabpanel" id="shade:page:1-panel-1" class="shade-tabs__panel" aria-labelledby="shade:page:1-tab-1" tabindex="0">First</div>'
      + '<div role="tabpanel" id="shade:page:1-panel-2" class="shade-tabs__panel" aria-labelledby="shade:page:1-tab-2" tabindex="0">Second</div></shade-tabs>'
    )
    // A tab outside tabs is refused.
    expect(codes([tabs[0]!])).toEqual(['widget'])
  })

  // A menu's links are a plain list until `shade-menu` upgrades it (roles, hidden, tabindex); its button needs the script.
  it('renders a dialog and a menu, refusing a menu item whose link is not allowed', () => {
    expect(html([widget('d', 'shade:dialog', { label: lit({ en: 'Open' }), title: lit({ en: 'Terms' }) }, { content: [text('c', 'Read')] })]))
      .toBe('<shade-dialog class="shade-dialog"><button type="button" class="shade-dialog__open" aria-haspopup="dialog" aria-controls="shade:page:1">Open</button><dialog id="shade:page:1" class="shade-dialog__dialog" aria-labelledby="shade:page:1-title"><div class="shade-dialog__header"><h2 id="shade:page:1-title" class="shade-dialog__title">Terms</h2><button type="button" class="shade-dialog__close">Schließen</button></div><div class="shade-dialog__body">Read</div></dialog></shade-dialog>')
    const items = [widget('m1', 'shade:menu-item', { label: lit({ en: 'Docs' }), link: lit({ kind: 'url', url: 'https://example.com/docs', newTab: true }) })]
    expect(html([widget('m', 'shade:menu', { label: lit({ en: 'More' }) }, { items })]))
      .toBe('<shade-menu class="shade-menu"><button type="button" id="shade:page:1-button" class="shade-menu__button" aria-haspopup="menu" aria-expanded="false" aria-controls="shade:page:1-menu" hidden>More</button><ul id="shade:page:1-menu" class="shade-menu__list" aria-labelledby="shade:page:1-button"><li><a class="shade-menu__item" href="https://example.com/docs" target="_blank" rel="noopener noreferrer">Docs</a></li></ul></shade-menu>')
    const bad = [widget('m1', 'shade:menu-item', { label: lit({ en: 'X' }), link: lit({ kind: 'url', url: 'javascript:alert(1)' }) })]
    expect(codes([widget('m', 'shade:menu', { label: lit({ en: 'More' }) }, { items: bad })])).toEqual(['property', 'widget'])
  })
})

// The widgets' refusals and the order their ids are handed out in (`shade:page:N`): the ids decide the markup.
describe('resolvePage: widget refusals, live properties and ids', () => {
  const widget = (id: string, component: string, props: Record<string, unknown> = {}, slots: Record<string, TreeNode[]> = {}): TreeNode => ({ id, type: 'component', component, props, slots } as TreeNode)
  const reasons = (nodes: TreeNode[], input: Partial<RenderInput> = {}) => render(nodes, input).issues.map(issue => issue.reason)
  /** In an interactive part that changes in the browser: a condition read from the island's state. */
  const changing = (...children: TreeNode[]): TreeNode => ({ id: 'ci', type: 'island', render: 'client', state: { open: { type: 'boolean', initial: lit(false) }, word: { type: 'text', initial: lit('Word') } }, children: [{ id: 'if', type: 'if', condition: bound('state.open'), then: children }] } as TreeNode)
  /** In an interactive part, standing still. */
  const interactive = (...children: TreeNode[]): TreeNode => ({ id: 'ci', type: 'island', render: 'client', state: { word: { type: 'text', initial: lit('Word') } }, children } as TreeNode)
  /** In a server island rendered per request: its properties can read the visitor, so they are live. */
  const perRequest = (...children: TreeNode[]) => render([{ id: 'sv', type: 'island', render: 'server', children } as TreeNode], { serverIslands: 'defer' })
  const visitor = bound('visitor.name')
  const consent = [{ key: 'videos.youtube', label: 'YouTube', hosts: ['https://www.youtube-nocookie.com'], privacyUrl: 'https://policies.google.com/privacy' }]
  const embed = (props: Record<string, unknown> = {}) => widget('v', 'shade:embed', { category: lit('videos.youtube'), url: lit({ en: 'https://www.youtube-nocookie.com/embed/abc' }), title: lit({ en: 'Film' }), ...props })
  const tab = (id: string, label: string, ...content: TreeNode[]) => widget(id, 'shade:tab', { label: lit({ en: label }) }, { content })
  const item = (id: string) => widget(id, 'shade:menu-item', { label: lit({ en: 'Docs' }), link: lit({ kind: 'url', url: 'https://example.com/docs' }) })
  const dialog = (id: string, props: Record<string, unknown> = {}, content: TreeNode[] = []) => widget(id, 'shade:dialog', { label: lit({ en: 'Open' }), title: lit({ en: 'T' }), ...props }, { content })
  /** The ids written in the markup, each once, in the order they first appear. */
  const ids = (written: string): string[] => [...new Set(written.match(/shade:page:\d+/g) ?? [])]

  it.each([
    ['a dialog', () => dialog('w'), 'shade:dialog'],
    ['tabs', () => widget('w', 'shade:tabs', {}, { tabs: [tab('t', 'One')] }), 'shade:tabs'],
    ['a menu', () => widget('w', 'shade:menu', {}, { items: [item('m')] }), 'shade:menu'],
    ['a navigation', () => widget('w', 'shade:navigation', {}), 'shade:navigation']
  ])('refuses %s in a part that changes in the browser, as it needs an id', (_label, make, name) => {
    expect(reasons([changing(make())])).toEqual([`${name} can't stand in a part that repeats or changes in the browser`])
    // Standing still in the same island it is allowed.
    expect(reasons([interactive(make())])).toEqual([])
  })

  it('refuses a tab or a menu item outside its parent, or in a part that changes in the browser', () => {
    expect(reasons([item('m')])).toEqual(['shade:menu-item stands only in shade:menu'])
    expect(reasons([tab('t', 'One')])).toEqual(['shade:tab stands only in shade:tabs'])
    expect(reasons([interactive(widget('w', 'shade:tabs', {}, { tabs: [{ id: 'if', type: 'if', condition: bound('state.word != \'\''), then: [tab('t', 'One')] } as TreeNode] }))])).toEqual(['shade:tab can\'t stand in a part that repeats or changes in the browser'])
    expect(reasons([interactive(widget('w', 'shade:menu', {}, { items: [{ id: 'if', type: 'if', condition: bound('state.word != \'\''), then: [item('m')] } as TreeNode] }))])).toEqual(['shade:menu-item can\'t stand in a part that repeats or changes in the browser'])
  })

  it('reports what a tabs or menu holds besides its own parts, and renders only its own', () => {
    const stray = text('x', 'stray')
    expect(reasons([widget('w', 'shade:tabs', {}, { tabs: [tab('t', 'One'), stray] })])).toEqual(['shade:tabs holds only its tabs'])
    expect(reasons([widget('w', 'shade:menu', {}, { items: [item('m'), stray] })])).toEqual(['shade:menu holds only its items'])
    // A condition around stray content does not hide it.
    expect(reasons([interactive(widget('w', 'shade:tabs', {}, { tabs: [tab('t', 'One'), { id: 'if', type: 'if', condition: bound('state.word != \'\''), then: [stray] } as TreeNode] }))])).toContain('shade:tabs holds only its tabs')
    // A tab among a menu's items is not a menu item: nothing of it is rendered.
    expect(html([widget('w', 'shade:menu', {}, { items: [tab('t', 'One')] })])).toBe('')
    // Tabs without a label of their own carry none.
    const unnamed = html([widget('w', 'shade:tabs', {}, { tabs: [tab('t', 'One')] })])
    expect(unnamed).toContain('<div role="tablist" class="shade-tabs__list" hidden>')
    expect(unnamed).not.toContain('aria-label="')
  })

  it('refuses a menu item whose link cannot be resolved, and writes the one that can', () => {
    const entry = { kind: 'entry', collection: 'pages', id: '0b8f6a1e-2c4d-4e5f-8a9b-1c2d3e4f5a6b' }
    const menu = (link: unknown) => [widget('w', 'shade:menu', {}, { items: [widget('m', 'shade:menu-item', { label: lit({ en: 'Docs' }), link: lit(link) })] })]
    const refused = ['A menu item needs a link that is allowed']
    // No resolver for pages, a page without an address, a resolver that throws, an address the allow-list refuses.
    expect(reasons(menu(entry))).toEqual(refused)
    expect(reasons(menu(entry), { links: () => undefined })).toEqual(refused)
    expect(reasons(menu(entry), { links: () => {
      throw new Error('boom')
    } })).toEqual(refused)
    expect(reasons(menu(entry), { links: () => 'javascript:alert(1)' })).toEqual(refused)
    const written = html(menu(entry), { links: () => '/over' })
    expect(written).toContain('<li><a class="shade-menu__item" href="/over">Docs</a></li>')
    expect(written).not.toContain('target=')
  })

  it('hands the ids out in the order the widgets ask for them', () => {
    // A dialog's, an accordion's and a navigation's own id is taken before its slots are resolved...
    const accordion = widget('a', 'shade:accordion', { exclusive: lit(true) }, { items: [widget('i', 'shade:disclosure', { summary: lit({ en: 'S' }) })] })
    const inDialog = html([dialog('d', {}, [accordion])])
    expect(ids(inDialog)).toEqual(['shade:page:1', 'shade:page:2'])
    expect(inDialog).toContain('<dialog id="shade:page:1" ')
    expect(inDialog).toContain('<details class="shade-disclosure" name="shade:page:2">')
    const inNavigation = html([widget('n', 'shade:navigation', {}, { items: [widget('m', 'shade:menu', {}, { items: [item('m1')] })] })])
    expect(ids(inNavigation)).toEqual(['shade:page:1', 'shade:page:2'])
    expect(inNavigation).toContain('<button type="button" id="shade:page:2-button"')
    // ...but tabs and a menu take theirs after: what stands inside them is numbered first.
    const tabsAround = html([widget('t', 'shade:tabs', { label: lit({ en: 'Pick' }) }, { tabs: [tab('t1', 'One', dialog('d'))] })])
    expect(ids(tabsAround)).toEqual(['shade:page:2', 'shade:page:1'])
    expect(tabsAround).toContain('<dialog id="shade:page:1" ')
    expect(tabsAround).toContain('<button type="button" role="tab" id="shade:page:2-tab-1"')
    // Siblings are numbered in page order, an accordion's name before its items.
    const row = html([
      dialog('d1'),
      widget('m', 'shade:menu', {}, { items: [item('m1')] }),
      widget('a', 'shade:accordion', { exclusive: lit(true) }, { items: [widget('i1', 'shade:disclosure', { summary: lit({ en: 'S' }) })] }),
      dialog('d2'),
      widget('n', 'shade:navigation', {})
    ])
    expect(ids(row)).toEqual(['shade:page:1', 'shade:page:2', 'shade:page:3', 'shade:page:4', 'shade:page:5'])
    expect(row).toContain('<dialog id="shade:page:1" ')
    expect(row).toContain('id="shade:page:2-button"')
    expect(row).toContain('<details class="shade-disclosure" name="shade:page:3">')
    expect(row).toContain('<dialog id="shade:page:4" ')
    // A refused widget takes no id.
    const skipped = pageHtml(render([changing(dialog('d0')), dialog('d')]))
    expect(ids(skipped)).toEqual(['shade:page:1'])
  })

  it('writes a dialog\'s close label from its own text, the site data\'s word or the state, and a heading level it knows', () => {
    expect(html([dialog('d', { closeLabel: lit({ en: 'Shut' }) })], { words: undefined })).toContain('<button type="button" class="shade-dialog__close">Shut</button>')
    const unworded = render([dialog('d')], { words: undefined })
    expect(pageHtml(unworded)).toBe('')
    expect(unworded.issues.map(issue => issue.reason)).toEqual(['shade:dialog needs the site data\'s words'])
    expect(html([dialog('d', { level: lit('3') })])).toContain('<h3 id="shade:page:1-title"')
    // The close label read from the island's state, with no site data's words needed.
    const live = render([interactive(dialog('d', { closeLabel: bound('state.word') }))], { words: undefined })
    expect(live.issues).toEqual([])
    expect(JSON.stringify(live.islands)).toContain('"kind":"live-text"')
    // A level a binding gives that the widget does not declare is not written as a tag.
    const odd = render([dialog('d', { level: bound('entry.title') })], { entry })
    expect(pageHtml(odd)).toContain('<h2 id="shade:page:1-title"')
    expect(pageHtml(odd)).not.toContain('Sky')
  })

  it('writes a navigation\'s own words, or the site data\'s, and says when it has neither', () => {
    const nav = (props: Record<string, unknown> = {}) => widget('n', 'shade:navigation', props, { items: [el('ul', 'ul', {}, [])] })
    const own = html([nav({ label: lit({ en: 'Site' }), toggleLabel: lit({ en: 'Open' }) })], { words: undefined })
    expect(own).toContain('aria-label="Site"')
    expect(own).toContain('>Open</button>')
    for (const props of [{}, { label: lit({ en: 'Site' }) }, { toggleLabel: lit({ en: 'Open' }) }]) {
      const unworded = render([nav(props)], { words: undefined })
      expect(pageHtml(unworded)).toBe('')
      expect(unworded.issues.map(issue => issue.reason)).toEqual(['shade:navigation needs the site data\'s words'])
    }
    // Its name and button are read before the page is: fixed when it renders.
    expect(reasons([interactive(nav({ label: bound('state.word') }))])).toContain('A navigation\'s properties are fixed when it renders')
  })

  it('marks a navigation with the breakpoint it folds at, and refuses one that is no breakpoint id', () => {
    const nav = (props: Record<string, unknown> = {}) => widget('n', 'shade:navigation', props, { items: [] })
    expect(html([nav()])).toMatch(/^<shade-navigation class="shade-navigation">/)
    expect(html([nav({ foldAt: lit('wide') })])).toMatch(/^<shade-navigation class="shade-navigation" data-shade-fold="wide">/)
    const odd = render([nav({ foldAt: lit('Not a key') })])
    expect(pageHtml(odd)).toMatch(/^<shade-navigation class="shade-navigation">/)
    expect(odd.issues).toEqual([expect.objectContaining({ code: 'widget', place: 'props.foldAt' })])
  })

  it('reports a property that is fixed when a widget renders, and says nothing of one that may change', () => {
    const fixed = (node: TreeNode) => perRequest(node).issues.map(issue => issue.reason)
    // The icon, the code sample, the navigation and the embed say it once, in their own words.
    expect(fixed(widget('i', 'shade:icon', { name: lit('mail'), label: visitor }))).toEqual(['An icon\'s properties are fixed when it renders'])
    expect(fixed(widget('c', 'shade:code', { code: lit({ en: 'x' }), language: visitor }))).toEqual(['A code sample\'s properties are fixed when it renders'])
    expect(fixed(widget('s', 'shade:accordion', { exclusive: visitor }))).toEqual(['shade:accordion\'s properties are fixed when it renders'])
    // Allowed: a disclosure's summary, a dialog's texts, a skip link's label (not whether a disclosure starts open).
    expect(fixed(widget('d', 'shade:disclosure', { summary: visitor }))).toEqual([])
    expect(fixed(dialog('d', { label: visitor, title: visitor, closeLabel: visitor }))).toEqual([])
    expect(fixed(widget('s', 'shade:skip-link', { label: visitor }))).toEqual([])
    expect(perRequest(widget('d', 'shade:disclosure', { summary: lit({ en: 'S' }), open: visitor })).issues)
      .toEqual([{ code: 'widget', nodeId: 'd', place: 'props.open', reason: 'Whether a disclosure starts open is fixed when it renders' }])
  })

  it('writes a skip link\'s label from the visitor when it is live, and checks its target either way', () => {
    const live = perRequest(widget('s', 'shade:skip-link', { label: visitor, target: lit('content') }))
    expect(live.issues).toEqual([])
    const payload = serverIslandPayload(live, (live.nodes[0] as ResolvedServerIsland).key)!
    expect(JSON.stringify(payload.template)).toContain('"href":"#content"')
    expect(JSON.stringify(payload.template)).toContain('"kind":"live-text"')
    expect(perRequest(widget('s', 'shade:skip-link', { label: visitor, target: lit('a b') })).issues.map(issue => issue.place)).toEqual(['props.target'])
    expect(html([widget('s', 'shade:skip-link', { target: lit('1st') })])).toBe('')
  })

  it('writes the year without a given clock or time zone, as the current year in UTC', () => {
    expect(html([widget('y', 'shade:year')])).toBe(`<shade-year>${new Date().getUTCFullYear()}</shade-year>`)
  })

  it('refuses an embed in an interactive part, and reports live properties of one rendered per request', () => {
    expect(reasons([interactive(embed())], { consent })).toEqual(['An embed can\'t stand in an interactive part'])
    expect(render([{ id: 'sv', type: 'island', render: 'server', children: [embed({ title: visitor })] } as TreeNode], { consent, serverIslands: 'defer' }).issues.map(issue => issue.reason)).toContain('An embed\'s properties are fixed when it renders')
  })

  it('writes an embed behind its consent, and refuses one without a category, address, title or words', () => {
    const written = html([embed({ ratio: lit('4:3') })], { consent })
    expect(written).toContain('https://www.youtube-nocookie.com/embed/abc')
    expect(written).toContain('Film')
    const problems = (props: Record<string, unknown>, input: Partial<RenderInput> = { consent }) => render([embed(props)], input).issues.map(issue => [issue.place, issue.reason])
    expect(problems({ category: lit('gone.video') })).toEqual([['props.category', 'There is no consent category "gone.video" of a plugin that is on']])
    expect(problems({ category: lit('gone.video') }, {})).toEqual([['props.category', 'There is no consent category "gone.video" of a plugin that is on']])
    expect(problems({ url: lit({ en: 'https://evil.example.org/x' }) })).toEqual([['props.url', 'An embed of videos.youtube loads from one of its hosts: https://www.youtube-nocookie.com']])
    expect(problems({ title: lit({ en: '' }) })).toEqual([['props.title', 'An embed needs a title: its frame is named by it']])
    expect(problems({}, { consent, words: undefined })).toEqual([[undefined, 'shade:embed needs the site data\'s words']])
    expect(pageHtml(render([embed()], { consent, words: undefined }))).toBe('')
    // A consent category with no privacy statement is written without one.
    expect(html([embed()], { consent: [{ ...consent[0]!, privacyUrl: undefined }] })).not.toContain('policies.google.com')
  })
})
