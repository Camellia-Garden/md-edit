import { useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react'
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import { IconButton } from './controls'
import type { Text as DocumentText } from '@codemirror/state'

// Markdown block maps are one-based here. Resolve soft line breaks before matching
// the clicked text node, since markup and rendered text have different offsets.
export function sourcePosition(event: MouseEvent<HTMLDivElement>, doc: DocumentText) {
  const hit = event.target as Element
  if (hit.closest('a, button, input, textarea, select, iframe, img, [contenteditable=true]')) return
  const block = hit.closest<HTMLElement>('[data-line]')
  if (!block) {
    if (event.currentTarget.querySelector('[data-line]')) return
    return { line: 1, offset: 0 }
  }
  let line = Number(block.dataset.line)
  const caret = document.caretPositionFromPoint?.(event.clientX, event.clientY)
  if (!caret || caret.offsetNode.nodeType !== Node.TEXT_NODE || !block.contains(caret.offsetNode)) {
    return { line, offset: 0 }
  }
  const node = caret.offsetNode
  const code = hit.closest('pre')
  if (code?.contains(node)) {
    const before = document.createRange()
    before.setStart(code, 0)
    before.setEnd(node, caret.offset)
    const preceding = before.toString()
    const fence = /^\s*(`{3,}|~{3,})/.test(doc.line(line).text)
    line += Number(fence) + preceding.split('\n').length - 1
    return { line, offset: preceding.length - preceding.lastIndexOf('\n') - 1 }
  }
  for (const br of block.querySelectorAll('br')) {
    if (!(br.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) break
    line++
  }
  line = Math.min(doc.lines, line)
  const source = doc.line(line).text
  const start = source.indexOf(node.textContent!)
  return { line, offset: start >= 0 ? start + caret.offset : 0 }
}

export function ReadingSearch({ page, close }: {
  page: RefObject<HTMLDivElement | null>; close: () => void
}) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [matches, setMatches] = useState<Range[]>([])
  const input = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    const root = page.current!.querySelector('.markdown-body')!
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const found: Range[] = []
    if (query) {
      const needle = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.parentElement?.closest('button, .katex-mathml')) continue
        for (const match of node.textContent!.matchAll(needle)) {
          const range = document.createRange()
          range.setStart(node, match.index)
          range.setEnd(node, match.index + match[0].length)
          found.push(range)
        }
      }
    }
    setMatches(found)
    setIndex(0)
  }, [query, page])
  useLayoutEffect(() => {
    const match = matches[index]
    if (!match) return
    CSS.highlights.set('reading-match', new Highlight(match))
    const container = page.current!
    const rect = container.getBoundingClientRect()
    const box = match.getBoundingClientRect()
    if (box.top < rect.top + 45 || box.bottom > rect.bottom) {
      container.scrollTop += box.top - rect.top - rect.height / 3
    }
    return () => { CSS.highlights.delete('reading-match') }
  }, [index, matches, page])
  const step = (delta: number) => {
    if (matches.length) setIndex((index + delta + matches.length) % matches.length)
    input.current?.focus()
  }
  return <div className="reading-search glass" role="search">
    <Search size={15} />
    <input autoFocus ref={input} aria-label="在文中查找" placeholder="在文中查找" value={query}
      onChange={e => setQuery(e.target.value)} onKeyDown={e => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) step(e.shiftKey ? -1 : 1)
      }} />
    <output>{matches.length ? index + 1 : 0} / {matches.length}</output>
    <IconButton icon={ChevronUp} label="上一处" onClick={() => step(-1)} />
    <IconButton icon={ChevronDown} label="下一处" onClick={() => step(1)} />
    <IconButton icon={X} label="关闭查找" onClick={close} />
  </div>
}
