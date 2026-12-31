import { EditorSelection, type ChangeSpec, type EditorState, type TransactionSpec } from '@codemirror/state'
import { parseMarkdown } from '../preview/markdown'

const inlineFormats = {
  bold: ['**', '粗体文字'],
  italic: ['*', '斜体文字'],
  strike: ['~~', '删除线文字'],
  math: ['$', 'x^2'],
} as const

type LineAction = 'paragraph' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' |
  'bullet' | 'ordered' | 'task' | 'quote'
type FormatAction = LineAction | keyof typeof inlineFormats | 'code' | 'link' | 'image' | 'table'
export type EditorAction = FormatAction | 'undo' | 'redo' | 'find'

function replace(from: number, to: number, insert: string, offset: number, length: number): TransactionSpec {
  const anchor = from + offset
  return { changes: { from, to, insert }, selection: { anchor, head: anchor + length } }
}

function inline(state: EditorState, action: keyof typeof inlineFormats): TransactionSpec {
  const { from, to } = state.selection.main
  const [marker, placeholder] = inlineFormats[action]
  const selected = state.sliceDoc(from, to)
  const text = selected || placeholder
  const left = state.sliceDoc(Math.max(0, from - 3), from)
  const right = state.sliceDoc(to, to + 3)
  const matches = (a: string, b: string) =>
    a.endsWith(marker) && b.startsWith(marker) &&
    !(action === 'italic' && a.endsWith('**') && !a.endsWith('***'))

  if (matches(left, right)) {
    return replace(from - marker.length, to + marker.length, selected, 0, selected.length)
  }
  if (text.length > 2 * marker.length && matches(text.slice(-3), text.slice(0, 3))) {
    const inner = text.slice(marker.length, -marker.length)
    return replace(from, to, inner, 0, inner.length)
  }

  // Markdown emphasis delimiters must touch non-whitespace content.
  const core = text.trim() || placeholder
  const start = text.length - text.trimStart().length
  const end = text.trim() ? text.trimEnd().length : text.length
  const insert = text.slice(0, start) + marker + core + marker + text.slice(end)
  return replace(from, to, insert, start + marker.length, core.length)
}

function inlineCode(state: EditorState) {
  const { from, to } = state.selection.main
  const selected = state.sliceDoc(from, to)
  const text = selected || '代码'
  let size = 1
  for (const run of text.matchAll(/`+/g)) size = Math.max(size, run[0].length + 1)
  const ticks = '`'.repeat(size)
  const pad = /^`|`$|^ .* $/.test(text) ? ' ' : ''
  const left = from - size - pad.length
  const right = to + size + pad.length
  if (left >= 0 && state.sliceDoc(left, from) === ticks + pad && state.sliceDoc(to, right) === pad + ticks) {
    return replace(left, right, selected, 0, selected.length)
  }
  const outer = /^`+/.exec(selected)?.[0]
  if (outer && selected.length > outer.length * 2 && selected.endsWith(outer)) {
    let inner = selected.slice(outer.length, -outer.length)
    if (inner.trim() && inner.startsWith(' ') && inner.endsWith(' ')) inner = inner.slice(1, -1)
    return replace(from, to, inner, 0, inner.length)
  }
  return replace(from, to, ticks + pad + text + pad + ticks, size + pad.length, text.length)
}

function link(state: EditorState, isImage: boolean): TransactionSpec {
  const { from, to } = state.selection.main
  const text = state.sliceDoc(from, to).trim()
  const prefix = isImage ? '![' : '['
  const url = /^(?:https?:\/\/|\.\.?\/|mailto:)\S+$/i.test(text) ? text : ''
  const label = !url && text ? text : isImage ? '图片描述' : '链接文字'
  const target = url || 'https://'
  const insert = prefix + label + '](' + target + ')'
  return url
    ? replace(from, to, insert, prefix.length, label.length)
    : replace(from, to, insert, prefix.length + label.length + 2, target.length)
}

/** Keep newly inserted blocks independent of the paragraphs on either side. */
export function insertStandalone(
  state: EditorState, body: string, offset = body.length, length = 0,
  { from, to }: { from: number; to: number } = state.selection.main,
) {
  const before = state.sliceDoc(Math.max(0, from - 2), from)
  const after = state.sliceDoc(to, to + 2)
  const prefix = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
  const suffix = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n'
  return replace(from, to, prefix + body + suffix, prefix.length + offset, length)
}

function table(state: EditorState) {
  const { from, to } = state.selection.main
  const selected = state.sliceDoc(from, to).trim()
  const rows = selected
    ? selected.split('\n').map(row => row.split('\t').map(cell => cell.trim().replaceAll('|', '\\|')))
    : [['列名 1', '列名 2', '列名 3']]
  const columns = rows.reduce((count, row) => Math.max(count, row.length), 2)
  const format = (row: string[]) =>
    '| ' + Array.from({ length: columns }, (_, i) => row[i] ?? '').join(' | ') + ' |'
  if (rows.length === 1) rows.push(Array.from({ length: columns }, (_, i) => `内容 ${i + 1}`))
  rows.splice(1, 0, Array(columns).fill('---'))
  return insertStandalone(state, rows.map(format).join('\n'), 2, rows[0][0].length)
}

function lines(state: EditorState, action: LineAction): TransactionSpec {
  const { doc } = state
  const { from, to, anchor, head } = state.selection.main
  const first = doc.lineAt(from).number
  // A selection ending exactly at the next line's start excludes that line.
  const last = doc.lineAt(Math.max(from, to - 1)).number
  const targets = []
  for (let n = first; n <= last; n++) {
    const line = doc.line(n)
    if (first !== last && !line.text.trim()) continue
    const indent = line.text.match(/^[ \t]*/)?.[0] ?? ''
    const text = line.text.slice(indent.length)
    const at = line.from + indent.length
    if (action === 'quote') {
      const marker = text.match(/^>[ \t]?/)?.[0] ?? ''
      targets.push({ at, marker, active: !!marker })
      continue
    }
    const quotes = text.match(/^(?:>[ \t]*)+/)?.[0] ?? ''
    const marker = text.slice(quotes.length).match(
      /^(?:#{1,6}(?=[ \t]|$)[ \t]*|(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\](?=[ \t]|$)[ \t]*)?)/,
    )?.[0] ?? ''
    const kind = marker.includes('[') ? 'task' : /^\d/.test(marker) ? 'ordered'
      : /^[-+*]/.test(marker) ? 'bullet' : ''
    const outdent = action.startsWith('h') && !quotes && (indent.length >= 4 || indent.includes('\t'))
    targets.push({
      at: outdent ? line.from : action === 'paragraph' ? at : at + quotes.length,
      marker: outdent ? indent + marker : action === 'paragraph' ? quotes + marker : marker,
      active: kind === action,
    })
  }
  const remove = targets.every(t => t.active)
  const changes: ChangeSpec[] = targets.map(({ at, marker, active }, i) => {
    const insert = remove || action === 'paragraph' ? ''
      : action === 'quote' ? '> '
      : action === 'task' ? (active ? marker : '- [ ] ')
      : action === 'bullet' ? '- '
      : action === 'ordered' ? `${i + 1}. `
      : '#'.repeat(Number(action[1])) + ' '
    return { from: at, to: at + marker.length, insert }
  })
  if (first === last && (action === 'paragraph' || action.startsWith('h'))) {
    const line = doc.line(first)
    const next = first < doc.lines ? doc.line(first + 1) : null
    // A Setext underline belongs to the heading. Leave a horizontal rule
    // following an ordinary ATX heading alone.
    if (next && /^ {0,3}(?:=+|-+)[ \t]*$/.test(next.text)) {
      const setext = parseMarkdown(doc.toString()).blocks.some(({ token }) =>
        token.type === 'heading_open' && token.map?.[0] === first - 1 && token.map[1] === first + 1)
      if (setext) changes.push({ from: line.to, to: next.to })
    }
    if (action === 'paragraph' && targets[0]?.marker.includes('#')) {
      const end = line.text.match(/[ \t]+#+[ \t]*$/)
      if (end && end.index! > targets[0].marker.length) changes.push({ from: line.to - end[0].length, to: line.to })
    }
  }
  const changeSet = state.changes(changes)
  return {
    changes: changeSet,
    selection: EditorSelection.single(changeSet.mapPos(anchor, 1), changeSet.mapPos(head, 1)),
  }
}

export function formatAction(state: EditorState, action: FormatAction): TransactionSpec {
  if (action === 'code') return inlineCode(state)
  if (action === 'image' || action === 'link') return link(state, action === 'image')
  if (action === 'table') return table(state)
  if (action in inlineFormats) return inline(state, action as keyof typeof inlineFormats)
  return lines(state, action as LineAction)
}

export function taskChange(state: EditorState, number: number, checked: boolean): TransactionSpec | null {
  if (!Number.isInteger(number) || number < 1 || number > state.doc.lines) return null
  const line = state.doc.line(number)
  const task = line.text.match(/^[ \t>]*(?:[-+*]|\d{1,9}[.)])[ \t]+\[([ xX])\](?=[ \t]|$)/)
  if (!task || (task[1] !== ' ') === checked) return null
  const from = line.from + task[0].length - 2
  return { changes: { from, to: from + 1, insert: checked ? 'x' : ' ' } }
}
