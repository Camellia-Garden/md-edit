import MarkdownIt, { type Token } from 'markdown-it'

export type Heading = { level: number; text: string; line: number }
export type MarkdownNode = {
  token: Token
  children: MarkdownNode[]
  task?: boolean
  anchor?: string
}

// Keep raw HTML as text. Only an explicitly typed fence can create a script frame.
const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

// Pasted raster images already contain only URL-safe ASCII. Avoid re-encoding
// megabytes on every keystroke. MarkdownIt's validateLink still checks all URLs.
const rasterData = /^data:image\/(?:png|jpeg|gif|webp);base64,[a-zA-Z0-9+/]+={0,2}$/
const normalizeLink = md.normalizeLink.bind(md)
md.normalizeLink = url => rasterData.test(url) ? url : normalizeLink(url)
// The bare URL detector otherwise rescans the entire image looking for domains.
// Limit this shortcut to a single standalone image with a plain label.
const containsLink = md.linkify.test.bind(md.linkify)
md.linkify.test = text => {
  if (text.length > 65_536 && text.startsWith('![') && text.endsWith(')')) {
    const label = /^!\[[^\[\]\\\n]*\]\(/.exec(text)
    if (label && rasterData.test(text.slice(label[0].length, -1))) return false
  }
  return containsLink(text)
}

function isEscaped(value: string, at: number) {
  let escapes = 0
  for (let i = at - 1; i >= 0 && value[i] === '\\'; --i) escapes++
  return escapes % 2 === 1
}

md.inline.ruler.before('escape', 'math_inline', (state, silent) => {
  const { src, pos, posMax } = state
  const parens = src.startsWith('\\(', pos)
  if (!parens && (src[pos] !== '$' || src[pos - 1] === '$' || /[\s$]/.test(src[pos + 1] || ' '))) return false
  const open = parens ? '\\(' : '$'
  const close = parens ? '\\)' : '$'
  const start = pos + open.length
  for (let end = start; end + close.length <= posMax && src[end] !== '\n'; end++) {
    if (!src.startsWith(close, end) || isEscaped(src, end)) continue
    const content = src.slice(start, end)
    if (!content.trim()) return false
    if (!parens) {
      // Avoid interpreting prices such as "$10 and $20" as an equation.
      if (/\s/.test(src[end - 1]) || /[\d$]/.test(src[end + 1])) return false
      if (/^\d+(?:[.,]\d+)*[。；，？！]/.test(content)) return false
    }
    if (!silent) {
      const token = state.push('math_inline', 'math', 0)
      token.markup = open
      token.content = content
    }
    state.pos = end + close.length
    return true
  }
  return false
})

md.block.ruler.before('fence', 'math_block', (state, start, end, silent) => {
  const lineText = (line: number) =>
    state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]).trimEnd()
  if (state.sCount[start] - state.blkIndent >= 4) return false
  const open = lineText(start).slice(0, 2)
  if (open !== '$$' && open !== '\\[') return false
  const close = open === '$$' ? '$$' : '\\]'
  const parts = []
  for (let line = start; line < end; line++) {
    if (line > start && state.sCount[line] < state.blkIndent && !state.isEmpty(line)) break
    const value = line === start ? lineText(line).slice(2) : lineText(line)
    if (value.endsWith(close) && !isEscaped(value, value.length - close.length)) {
      if (silent) return true
      parts.push(value.slice(0, -2))
      const token = state.push('math_block', 'math', 0)
      token.block = true
      token.markup = open
      token.map = [start, line + 1]
      token.content = parts.join('\n').trim()
      state.line = line + 1
      return true
    }
    parts.push(value)
  }
  return false
}, { alt: ['paragraph', 'reference', 'blockquote', 'list'] })

function asTree(tokens: Token[]): MarkdownNode[] {
  const result: MarkdownNode[] = []
  let branch = result
  const stack: MarkdownNode[][] = []
  for (const token of tokens) {
    if (token.nesting === -1) {
      branch = stack.pop() || result
      continue
    }
    const node: MarkdownNode = { token, children: token.children ? asTree(token.children) : [] }
    branch.push(node)
    if (token.nesting === 1) {
      stack.push(branch)
      branch = node.children
    }
  }
  return result
}

export function plainText(nodes: MarkdownNode[]): string {
  return nodes.map(({ token, children }) => {
    if (children.length) return plainText(children)
    if (token.type === 'softbreak' || token.type === 'hardbreak') return ' '
    return token.content
  }).join('')
}

function readMarkdown(text: string) {
  const blocks = asTree(md.parse(text, {}))
  const headings: Heading[] = []
  const anchors = new Set<string>()
  function annotate(nodes: MarkdownNode[]) {
    for (const node of nodes) {
      const { token, children } = node
      if (token.type === 'heading_open' && token.map) {
        const label = plainText(children).trim()
        headings.push({ level: Number(token.tag[1]), text: label, line: token.map[0] + 1 })
        const slug = label.toLowerCase().replace(/[^\p{L}\p{M}\p{N}_\s-]/gu, '').replace(/\s+/g, '-') || 'section'
        let id = slug
        for (let suffix = 1; anchors.has(id); suffix++) id = `${slug}-${suffix}`
        anchors.add(id)
        node.anchor = id
      } else if (token.type === 'list_item_open' && children[0]?.token.type === 'paragraph_open') {
        const inline = children[0].children[0]
        const first = inline?.children[0]?.token
        const marker = first?.type === 'text' && /^\[([ xX])\](?:[ \t]+|$)/.exec(inline.token.content)
        if (marker) {
          node.task = marker[1].toLowerCase() === 'x'
          first.content = first.content.slice(marker[0].length)
        }
      }
      if (token.block) annotate(children)
    }
  }
  annotate(blocks)
  return { blocks, headings }
}

// The outline and preview usually ask for the same revision in the same render.
let last: { text: string; parsed: ReturnType<typeof readMarkdown> } | undefined
export function parseMarkdown(text: string) {
  if (last?.text !== text) last = { text, parsed: readMarkdown(text) }
  return last.parsed
}

export function getHeadings(text: string): Heading[] {
  return parseMarkdown(text).headings
}

export function fenceKind(info: string) {
  const language = info.trim().split(/\s+/, 1)[0].toLowerCase()
  if (language === 'interactive') return 'interactive-html'
  if (language === 'svg' || language === 'mermaid' || language === 'interactive-html') return language
  return 'code'
}
