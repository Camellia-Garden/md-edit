import type { EditorState, TransactionSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { fenceKind, parseMarkdown, type MarkdownNode } from '../preview/markdown'
import { insertStandalone } from './actions'

export type BlockKind = 'code' | 'math-block' | 'mermaid' | 'svg' | 'interactive-html'
export type BlockInput = { kind: BlockKind; lang: string; content: string }
type Range = { from: number; to: number }
export type EditorBlock = BlockInput & Range

// Use the preview parser's source maps, including for blocks inside lists and quotes.
export function blockAt(state: EditorState, line: number): EditorBlock | null {
  const { doc } = state
  if (!Number.isInteger(line) || line < 1 || line > doc.lines) return null
  function find(nodes: MarkdownNode[]): EditorBlock | null {
    for (const { token, children } of nodes) {
      if (!token.block || !token.map) continue
      const [start, end] = token.map
      if (line <= start || line > end) continue
      if (token.type === 'fence' || token.type === 'math_block') {
        const math = token.type === 'math_block'
        const opening = doc.line(start + 1)
        const offset = opening.text.indexOf(token.markup || '$$')
        const lang = token.info.trim()
        return {
          from: opening.from + Math.max(offset, 0),
          to: doc.line(end).to,
          kind: math ? 'math-block' : fenceKind(lang),
          lang,
          content: math ? token.content : token.content.replace(/\n$/, ''),
        }
      }
      const nested = find(children)
      if (nested) return nested
    }
    return null
  }
  return find(parseMarkdown(doc.toString()).blocks)
}

export function getBlock(view: EditorView, line?: number) {
  const { state } = view
  return blockAt(state, line ?? state.doc.lineAt(state.selection.main.head).number)
}

export function serializeBlock({ kind, lang, content }: BlockInput): string {
  content = content.replace(/\r\n?/g, '\n')
  if (kind === 'math-block') {
    if (/^(?:\$\$|\\\[)/.test(content.trimStart())) {
      const nodes = parseMarkdown(content).blocks
      if (nodes.length === 1 && nodes[0].token.type === 'math_block') content = nodes[0].token.content
    }
    // An extra closing delimiter must never turn the rest of a pasted formula
    // into new, potentially interactive blocks in the preview.
    if (/\$\$[^\S\r\n]*$/m.test(content)) {
      return serializeBlock({ kind: 'code', lang: 'latex', content })
    }
    return '$$\n' + content + '\n$$'
  }
  let info: string = kind
  if (kind === 'interactive-html') {
    // Preserve the original spelling and sizing when editing an existing block.
    const header = lang.split(/[\r\n]/, 1)[0].replaceAll('\x60', '').trim()
    info = fenceKind(header) === 'interactive-html' ? header : 'interactive'
  }
  if (kind === 'code') {
    info = lang.split(/[\r\n]/, 1)[0].replaceAll('`', '').trim()
    // Only the corresponding block tool can create a special-purpose fence.
    const reserved = fenceKind(info)
    if (reserved !== 'code') {
      info = { 'interactive-html': 'html', svg: 'xml', mermaid: 'text' }[reserved]
    }
  }
  let size = 3
  for (const run of content.matchAll(/`+/g)) size = Math.max(size, run[0].length + 1)
  const fence = '`'.repeat(size)
  return fence + info + '\n' + content + '\n' + fence
}

export function blockChange(state: EditorState, block: BlockInput, range?: Range): TransactionSpec {
  const body = serializeBlock(block)
  if (!range) {
    const selection = state.selection.main
    const current = selection.empty ? blockAt(state, state.doc.lineAt(selection.head).number) : null
    // Inserting into another fence could close it early or turn plain code into
    // an interactive block. Without an explicit selection, insert after it.
    const target = current ? { from: current.to, to: current.to } : selection
    return insertStandalone(state, body, body.length, 0, target)
  }
  const { from, to } = range
  const prefix = state.sliceDoc(state.doc.lineAt(from).from, from)
  const continuation = prefix.replace(/[^>\t ]/g, ' ')
  const insert = body.split('\n').join('\n' + continuation)
  return { changes: { from, to, insert }, selection: { anchor: from + insert.length } }
}

export function applyBlock(view: EditorView, block: BlockInput, range?: Range) {
  view.dispatch({ ...blockChange(view.state, block, range), scrollIntoView: true, userEvent: 'input.block' })
  view.focus()
}
