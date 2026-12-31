import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { EditorView } from '@codemirror/view'

interface Props {
  views: Map<number, EditorView>
  id: number
  text: string
  preview?: RefObject<HTMLDivElement | null>
  size: number
}

// Both the map and the viewport are measured in scroll coordinates. In particular,
// a wrapped paragraph occupies more space than a single short source line.
export function Minimap({ views, id, text, preview, size }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const thumb = useRef<HTMLDivElement>(null)
  const percent = useRef<HTMLOutputElement>(null)
  useLayoutEffect(() => {
    const active = views.get(id)
    if (!active) return
    const view = active
    const scroller = preview?.current ?? view.scrollDOM
    const element = root.current!
    const image = canvas.current!
    const slider = thumb.current!
    const doc = view.state.doc
    const article = preview?.current?.querySelector('.markdown-body')
    let mapHeight = 0, boxHeight = 0, boxTop = 0, total = 0
    let frame = 0, redraw = true, grab: number | null = null

    function paint() {
      total = scroller.scrollHeight
      const width = element.clientWidth
      const scale = window.devicePixelRatio || 1
      const step = preview ? size * 1.9 : view.defaultLineHeight
      const rowCount = Math.max(1, Math.round(total / Math.max(1, step)))
      mapHeight = Math.min(element.clientHeight, Math.max(35, rowCount * 4))
      image.width = Math.round(width * scale)
      image.height = Math.round(mapHeight * scale)
      image.style.height = mapHeight + 'px'
      const ctx = image.getContext('2d')!
      ctx.scale(scale, scale)
      const count = Math.min(rowCount, image.height)
      const gap = mapHeight / count
      const padding = preview ? 0 : view.documentPadding.top
      const bottom = preview ? 0 : view.documentPadding.bottom
      const top = scroller.getBoundingClientRect().top - scroller.scrollTop
      const sections = Array.from(article?.querySelectorAll<HTMLElement>(':scope > [data-line]:not([hidden])') || [],
        node => ({ y: node.getBoundingClientRect().top - top, line: Number(node.dataset.line) }))
      let section = 0
      const unit = Math.max(.62, (width - 10) / 79)
      // Bound work by the canvas resolution even for multi-megabyte documents.
      for (let row = 0; row < count; row++) {
        const y = (row + .5) * total / count
        let content: string
        if (preview) {
          while (sections[section + 1]?.y <= y) section++
          const first = sections[section] ?? { y: 0, line: 1 }
          const next = sections[section + 1] ?? { y: total, line: doc.lines + 1 }
          if (y < first.y) continue
          const ratio = (y - first.y) / Math.max(1, next.y - first.y)
          content = doc.line(Math.min(doc.lines, first.line + Math.floor(ratio * (next.line - first.line)))).text.slice(0, 140)
        } else {
          if (y < padding || y >= total - bottom) continue
          const block = view.lineBlockAtHeight(y - padding)
          const wraps = Math.max(1, Math.round(block.height / step))
          const part = Math.min(wraps - 1, Math.max(0, Math.floor((y - padding - block.top) / step)))
          const length = Math.ceil(block.length / wraps)
          const from = Math.min(block.to, block.from + part * length)
          content = doc.sliceString(from, Math.min(block.to, from + Math.min(140, length)))
        }
        if (!content.trim()) continue
        const heading = /^\s*#{1,6}\s/.test(content)
        ctx.fillStyle = heading ? '#1466bc' : /^\s*(?:>|\||[-+*] )/.test(content) ? '#287b87' :
          /^\s*(?:\x60{3}|~{3}|\$\$)/.test(content) ? '#a04b83' : '#466687'
        const rowHeight = Math.max(1 / scale, gap * (heading ? .78 : .54))
        let x = 4
        for (let i = 0; i < content.length && x < width - 4; i++) {
          const code = content.charCodeAt(i)
          const advance = unit * (code > 255 ? 1.8 : code === 9 ? 4 : 1)
          if (code > 32) {
            ctx.globalAlpha = heading ? .95 : .45 + code % 5 * .1
            ctx.fillRect(x, row * gap, advance * .84, rowHeight)
          }
          x += advance
        }
      }
    }

    function update() {
      frame = 0
      if (redraw || total !== scroller.scrollHeight) paint()
      redraw = false
      const space = total - scroller.clientHeight
      const fraction = space > 0 ? Math.max(0, Math.min(1, scroller.scrollTop / space)) : 0
      boxHeight = Math.min(mapHeight, Math.max(12, mapHeight * scroller.clientHeight / Math.max(total, 1)))
      boxTop = fraction * (mapHeight - boxHeight)
      slider.style.height = boxHeight + 'px'
      slider.style.transform = 'translateY(' + boxTop + 'px)'
      const value = space > 0 ? Math.round(fraction * 100) : 100
      percent.current!.textContent = value + '%'
      element.setAttribute('aria-valuenow', String(value))
      const lineAt = (y: number) => doc.lineAt(view.lineBlockAtHeight(Math.max(0, y - view.documentPadding.top)).from).number
      const range = preview ? '' : '第 ' + lineAt(scroller.scrollTop) + '–' + lineAt(scroller.scrollTop + scroller.clientHeight - 1) + ' 行，共 ' + doc.lines + ' 行 · '
      element.title = range + value + '% · 点击跳转，拖动方框滚动'
    }
    function schedule(repaint = false) {
      redraw ||= repaint
      if (!frame) frame = requestAnimationFrame(update)
    }
    const onScroll = () => schedule()
    const resize = new ResizeObserver(() => schedule(true))
    for (const node of [element, scroller, article || view.contentDOM]) resize.observe(node)
    scroller.addEventListener('scroll', onScroll)
    function move(e: PointerEvent) {
      if (grab === null || mapHeight <= boxHeight) return
      const offset = e.clientY - element.getBoundingClientRect().top - grab
      scroller.scrollTop = Math.max(0, Math.min(1, offset / (mapHeight - boxHeight))) * (total - scroller.clientHeight)
    }
    function down(e: PointerEvent) {
      if (e.button !== 0) return
      e.preventDefault()
      element.setPointerCapture(e.pointerId)
      const y = e.clientY - element.getBoundingClientRect().top
      grab = y >= boxTop && y <= boxTop + boxHeight ? y - boxTop : boxHeight / 2
      move(e)
    }
    function release() { grab = null }
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) return
      e.preventDefault()
      scroller.scrollTop += e.deltaY * (e.deltaMode === 1 ? size * 1.9 : e.deltaMode === 2 ? scroller.clientHeight : 1)
    }
    function key(e: KeyboardEvent) {
      const distances: Record<string, number> = { ArrowDown: size * 1.9, ArrowUp: -size * 1.9,
        PageDown: scroller.clientHeight, PageUp: -scroller.clientHeight, Home: -total, End: total }
      if (e.key in distances) { e.preventDefault(); scroller.scrollTop += distances[e.key] }
    }
    element.addEventListener('pointerdown', down)
    element.addEventListener('pointermove', move)
    element.addEventListener('lostpointercapture', release)
    element.addEventListener('wheel', wheel, { passive: false })
    element.addEventListener('keydown', key)
    schedule(true)
    return () => {
      resize.disconnect()
      cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', onScroll)
      element.removeEventListener('pointerdown', down)
      element.removeEventListener('pointermove', move)
      element.removeEventListener('lostpointercapture', release)
      element.removeEventListener('wheel', wheel)
      element.removeEventListener('keydown', key)
    }
  }, [views, id, text, preview, size])
  return <div className="minimap">
    <div className="map-track" ref={root} role="scrollbar" aria-label="文档缩略图" tabIndex={0}
      aria-controls={preview ? 'preview' : 'source-' + id} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100}>
      <canvas ref={canvas} aria-hidden="true" /><div className="map-window" ref={thumb} />
    </div>
    <output ref={percent} aria-live="off" title="滚动进度" />
  </div>
}
