import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Bookmark, Check, Copy, Highlighter, MessageSquareText, Pencil, Trash2, X } from 'lucide-react'
import { IconButton, Modal } from './controls'
import { keyFor, put, read, type Mark } from './library'
import { unfold, type Page } from './Section'
import type { Tab } from './documents'

const colors = { gold: '麦穗黄', rose: '樱花粉', mint: '薄荷绿', sky: '晴空蓝' }
const shades = Object.keys(colors) as Mark['color'][]
type Bubble = { mark: Mark; left: number; top: number }
type Props = { tab: Tab; page: Page; opened: boolean; close: () => void; notify: (message: string) => void }

// A quote can move when paragraphs are inserted. Resolve repeated text with the
// surrounding words, leaving ambiguous passages in the list for manual review.
export function locate(text: string, mark: Mark) {
  const { at, quote, before, after } = mark
  if (!quote) return -1
  const first = text.indexOf(quote)
  if (first < 0 || text.indexOf(quote, first + 1) < 0) return first
  let best = -1, high = 0
  for (let pos = first; pos !== -1; pos = text.indexOf(quote, pos + 1)) {
    let score = 0
    for (let i = 1; i <= before.length && text[pos - i] === before.at(-i); i++) score++
    for (let j = 0; j < after.length && text[pos + quote.length + j] === after[j]; j++) score++
    if (score === high && pos !== at && best !== at) best = -1
    if (score > high || (score === high && pos === at)) { high = score; best = pos }
  }
  return best
}

function textIndex(root: Element) {
  const nodes: { node: Node; start: number; end: number }[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let n = 0
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const start = n
    n += node.textContent!.length
    nodes.push({ node, start, end: n })
  }
  const content = root.textContent || ''
  return (mark: Mark) => {
    const pos = locate(content, mark)
    if (pos < 0) return
    const first = nodes.find(x => x.end > pos)
    const last = nodes.find(x => x.end >= pos + mark.quote.length)
    if (!first || !last) return
    const range = new Range()
    range.setStart(first.node, pos - first.start)
    range.setEnd(last.node, pos + mark.quote.length - last.start)
    return range
  }
}

export function Notes({ tab, page, opened, close, notify }: Props) {
  const key = keyFor(tab)
  const [marks, setMarks] = useState<Mark[]>([])
  const [ready, setReady] = useState(false)
  const [bubble, setBubble] = useState<Bubble>()
  const [editing, setEditing] = useState<Mark>()
  const [missing, setMissing] = useState<string[]>([])
  const ranges = useRef(new Map<string, Range>())
  useEffect(() => {
    let live = true
    read('notes', key).then(data => { if (live) { setMarks(data || []); setReady(true) } })
      .catch(() => notify('无法读取本机批注'))
    return () => { live = false }
  }, [key, notify])

  useLayoutEffect(() => {
    const article = page.current!.querySelector('.markdown-body')!
    const index = marks.length ? textIndex(article) : () => undefined
    const highlights = shades.map(() => new Highlight())
    const detached: string[] = []
    ranges.current.clear()
    for (const mark of marks) {
      const range = index(mark)
      if (!range) { detached.push(mark.id); continue }
      ranges.current.set(mark.id, range)
      highlights[shades.indexOf(mark.color)].add(range)
    }
    setMissing(detached)
    shades.forEach((color, i) => CSS.highlights.set('ink-' + color, highlights[i]))
    return () => { shades.forEach(color => CSS.highlights.delete('ink-' + color)) }
  }, [page, marks, tab.text])

  useEffect(() => {
    const host = page.current!
    const hide = () => setBubble(undefined)
    const clear = (e: Event) => {
      if (!(e.target as Element)?.closest?.('.mark-bar')) hide()
    }
    function select() {
      const root = host.querySelector('.markdown-body')!
      const selection = window.getSelection()
      if (!ready || !selection?.rangeCount || selection.isCollapsed || opened || editing) return hide()
      const range = selection.getRangeAt(0)
      if (!root.contains(range.commonAncestorContainer) || !range.toString().trim()) return hide()
      const prefix = new Range()
      prefix.setStart(root, 0)
      prefix.setEnd(range.startContainer, range.startOffset)
      const at = prefix.toString().length
      const quote = range.toString()
      const text = root.textContent!
      const mark = { id: crypto.randomUUID(), at, quote, before: text.slice(Math.max(0, at - 28), at),
        after: text.slice(at + quote.length, at + quote.length + 28), color: 'gold' as const, note: '', starred: false }
      const rect = range.getBoundingClientRect()
      setBubble({ mark, left: Math.min(innerWidth - 175, Math.max(175, rect.left + rect.width / 2)),
        top: rect.top > 93 ? rect.top - 48 : Math.min(innerHeight - 55, rect.bottom + 6) })
    }
    host.addEventListener('scroll', hide)
    window.addEventListener('resize', hide)
    document.addEventListener('pointerdown', clear)
    document.addEventListener('selectionchange', select)
    return () => {
      host.removeEventListener('scroll', hide)
      window.removeEventListener('resize', hide)
      document.removeEventListener('pointerdown', clear)
      document.removeEventListener('selectionchange', select)
    }
  }, [page, ready, editing, opened])

  async function update(mark: Mark, drop = false) {
    const next = marks.filter(m => m.id !== mark.id)
    if (!drop) next.unshift(mark)
    try {
      await put('notes', key, next)
      setMarks(next)
      setEditing(undefined)
      setBubble(undefined)
      window.getSelection()?.removeAllRanges()
      if (!drop) notify(tab.path || tab.demo ? '已记入本机批注' : '已标记，请保存文档以保留批注')
    } catch { notify('本机批注保存失败') }
  }
  function visit(mark: Mark) {
    const range = ranges.current.get(mark.id)
    if (!range) return
    close()
    const host = page.current!
    if (!range.getClientRects().length) unfold(host)
    host.scrollTop += range.getBoundingClientRect().top - host.getBoundingClientRect().top - host.clientHeight * .32
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); notify('已复制'); setBubble(undefined) }
    catch { notify('复制失败，请按 Ctrl+C 复制') }
  }
  return <>
    {bubble && !editing && !opened && <div className="mark-bar" style={{ left: bubble.left, top: bubble.top }} onMouseDown={e => e.preventDefault()}>
      <IconButton icon={Copy} label="复制选文" onClick={() => void copy(bubble.mark.quote)}/>
      <Highlighter size={15}/>{shades.map(color => <button key={color} data-shade={color}
        title={colors[color]} aria-label={colors[color]} onClick={() => void update({ ...bubble.mark, color })}/>)}
      <button onClick={() => setEditing(bubble.mark)}><MessageSquareText size={15}/>批注</button>
      <button onClick={() => void update({ ...bubble.mark, starred: true })}><Bookmark size={15}/>摘录</button>
      <IconButton icon={X} label="关闭选文菜单" onClick={() => setBubble(undefined)} />
    </div>}
    {editing ? <Modal title="写下批注" close={() => setEditing(undefined)}>
      <div className="note-edit">
        <blockquote>{editing.quote}</blockquote>
        <textarea autoFocus placeholder="此刻的想法…" aria-label="批注内容" value={editing.note}
          onChange={e => setEditing({ ...editing, note: e.target.value })}/>
        <div>{shades.map(color => <button key={color} data-shade={color} aria-label={colors[color]} title={colors[color]}
          onClick={() => setEditing({ ...editing, color })}>{editing.color === color && <Check size={13}/>}</button>)}
          <button aria-pressed={editing.starred} onClick={() => setEditing({ ...editing, starred: !editing.starred })}>
            <Bookmark size={16} fill={editing.starred ? 'currentColor' : 'none'}/>收藏摘录</button>
        </div>
      </div>
      <footer><button onClick={() => setEditing(undefined)}>取消</button>
        <button className="primary" onClick={() => void update(editing)}>保存批注</button></footer>
    </Modal> : opened && <Modal title="批注与摘录" close={close}>
      <div className="library">
        {!marks.length && <p>选中正文，在浮动菜单里选择荧光笔颜色、写批注或收藏摘录。标记只保存在这台设备上。</p>}
        {marks.map(m => <section key={m.id}>
          <button className="passage" disabled={missing.includes(m.id)} onClick={() => visit(m)}>
            <span data-shade={m.color}/>{m.starred && <Bookmark size={15}/>}<b>{m.quote}</b></button>
          {m.note && <p>{m.note}</p>}
          <div>{missing.includes(m.id) ? '原文已变化，无法定位' : '点击引文定位'}
            <IconButton icon={Copy} label="复制摘录" onClick={() => void copy(m.quote)}/>
            <IconButton icon={Pencil} label="修改批注" onClick={() => setEditing(m)}/>
            <IconButton icon={Trash2} label="移除标记" onClick={() => void update(m, true)}/>
          </div>
        </section>)}
      </div>
    </Modal>}
  </>
}
