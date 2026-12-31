import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Minus, Plus, RotateCcw, X } from 'lucide-react'
import { IconButton } from './controls'

export type Page = RefObject<HTMLDivElement | null>

export function unfold(page: Element) {
  page.querySelectorAll('.fold[aria-expanded=false]').forEach(b => b.setAttribute('aria-expanded', 'true'))
  page.querySelectorAll<HTMLElement>('.markdown-body > [hidden]').forEach(el => el.hidden = false)
}

export function fold(button: HTMLButtonElement) {
  const article = button.closest('.markdown-body')!
  button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') === 'false'))
  let level = 7
  for (const child of Array.from(article.children) as HTMLElement[]) {
    const n = /^H[1-6]$/.test(child.tagName) ? Number(child.tagName[1]) : 8
    if (n <= level) level = 7
    child.hidden = level < 7
    if (!child.hidden && child.querySelector(':scope > .fold[aria-expanded=false]')) level = n
  }
}

type Place = { line: number; ratio: number; fraction: number }
function lastBlock(blocks: HTMLElement[], test: (el: HTMLElement) => boolean) {
  let left = 0, right = blocks.length
  while (left < right) {
    const mid = (left + right) >> 1
    if (test(blocks[mid])) left = mid + 1
    else right = mid
  }
  return blocks[left - 1]
}

export function useBookmark(page: Page, id: number, path: string, enabled: boolean, positions: ReadonlyMap<number, unknown>) {
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const host = page.current
    const article = host?.querySelector<HTMLElement>('.markdown-body')
    if (!host || !article || !bar.current || !id) return
    const key = 'bookmark:' + path.toLowerCase()
    let blocks: HTMLElement[] = []
    let saved: Place | undefined
    let touched = false
    const canSave = enabled && path
    const refresh = () => {
      blocks = Array.from(article.querySelectorAll<HTMLElement>(':scope > [data-line]:not([hidden])'))
    }
    refresh()
    if (!positions.has(id)) host.scrollTop = 0
    if (canSave && !positions.has(id)) {
      try { saved = JSON.parse(localStorage.getItem(key) || 'null') } catch { /* No usable position. */ }
    }
    function show() {
      if (!saved || touched) return
      const element = lastBlock(blocks, el => Number(el.dataset.line) <= saved!.line)
      const height = host!.scrollHeight - host!.clientHeight
      if (saved.fraction === 1 || !element) host!.scrollTop = height * saved.fraction
      else {
        const rect = element.getBoundingClientRect()
        host!.scrollTop += rect.top - host!.getBoundingClientRect().top + rect.height * saved.ratio
      }
    }
    let timer = 0
    function store() {
      if (!canSave || !touched) return
      const height = host!.scrollHeight - host!.clientHeight
      if (height <= 0) return
      const top = host!.getBoundingClientRect().top
      const element = lastBlock(blocks, el => el.getBoundingClientRect().top <= top + 1) ?? blocks[0]
      const rect = element?.getBoundingClientRect()
      const place: Place = {
        line: Number(element?.dataset.line || 1), ratio: rect ? (top - rect.top) / Math.max(rect.height, 1) : 0,
        fraction: host!.scrollTop >= height - 1 ? 1 : host!.scrollTop / height,
      }
      try { localStorage.setItem(key, JSON.stringify(place)) } catch { /* Storage disabled. */ }
    }
    const progress = () => {
      const height = host.scrollHeight - host.clientHeight
      if (bar.current) bar.current.style.transform = 'scaleX(' + (height > 0 ? host.scrollTop / height : 1) + ')'
      clearTimeout(timer)
      if (touched) timer = window.setTimeout(store, 220)
    }
    function touch() { touched = true }
    const onScroll = () => { if (!saved) touch(); progress() }
    const resizing = new ResizeObserver(() => { refresh(); show(); progress() })
    resizing.observe(article)
    resizing.observe(host)
    show()
    progress()
    host.addEventListener('scroll', onScroll)
    window.addEventListener('pagehide', store)
    const signals = ['pointerdown','keydown','wheel']
    signals.forEach(name => window.addEventListener(name, touch, true))
    return () => {
      clearTimeout(timer)
      resizing.disconnect()
      host.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', store)
      signals.forEach(name => window.removeEventListener(name, touch, true))
      store()
    }
  }, [id, path, enabled, positions, page])
  return bar
}

export function Lightbox({ src, alt, close }: { src: string; alt: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [view, set] = useState({ x: 0, y: 0, scale: 1 })
  const reset = () => set({ x: 0, y: 0, scale: 1 })
  const zoom = (step: number, x = 0, y = 0) => set(old => {
    const scale = Math.min(12, Math.max(.25, old.scale * 1.2 ** step))
    return { scale, x: x + (old.x - x) * scale / old.scale, y: y + (old.y - y) * scale / old.scale }
  })
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog className="lightbox" aria-label="查看大图" ref={dialog} onCancel={close}
    onClick={e => { if (e.target === e.currentTarget) close() }}
    onWheel={e => zoom(-Math.sign(e.deltaY), e.clientX - innerWidth/2, e.clientY - innerHeight/2)}
    onKeyDown={e => {
      if (e.key === '+' || e.key === '=') zoom(1)
      if (e.key === '-') zoom(-1)
      if (e.key === '0') reset()
    }}>
    <img src={src} alt={alt} draggable={false} referrerPolicy="no-referrer"
      style={{ transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')' }}
      onDoubleClick={reset}
      onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        const { movementX, movementY } = e
        set(v => ({ ...v, x: v.x + movementX, y: v.y + movementY }))
      }} />
    <div><IconButton icon={Minus} label="缩小图片" onClick={() => zoom(-1)} />
      <output>{Math.round(view.scale * 100)}%</output>
      <IconButton icon={Plus} label="放大图片" onClick={() => zoom(1)} />
      <IconButton icon={RotateCcw} label="重置图片" onClick={reset} />
      <IconButton icon={X} label="关闭大图" onClick={close} /></div>
  </dialog>
}
