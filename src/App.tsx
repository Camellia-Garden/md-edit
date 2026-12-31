import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { EditorView } from '@codemirror/view'
import {
  BookOpen, NotebookPen, Check, ChevronRight, ChevronsUpDown, CodeXml, Copy, FileText, Files, FolderOpen,
  History, Link2, Link2Off, Minus, PanelLeft, PencilLine, Plus, Save, Search, Settings2, Square, X, Wallpaper, Maximize, Minimize,
} from 'lucide-react'
import { applyAction, applyBlock, createEditor, getBlock, jumpToLine, toggleTask, type BlockInput, type BlockKind } from './editor'
import { Preview, getHeadings } from './preview'
import { actions, IconButton, MainMenu, OutlineTitle, Toolbar, type Run } from './controls'
import { BlockPanel, Help, initialBlock, Recent, Settings } from './Panels'
import { useDocuments, type Tab } from './documents'
import { usePreferences } from './preferences'
import { Minimap } from './Minimap'
import { ReadingSearch, sourcePosition } from './Reading'

import { Archive, FolderPanel } from './Archive'
import { Lightbox, unfold, useBookmark } from './Section'
import { Notes } from './Notes'
import { ExportPanel } from './ExportPanel'

const desktop = window.desktop
type Panel = 'archive' | 'notes' | 'folder' | 'export' | 'help' | 'settings' | 'recent' | {
  id: number
  input: BlockInput
  range?: { from: number; to: number }
} | null

const slashItems = ['h1','h2','h3','task','bullet','ordered','table','quote','block','math-block','mermaid','svg','interactive-html','image','link','h4','h5','h6'] as const

function Editor({ tab, visible, run, views, change, scroll, notify }: {
  tab: Tab; run: Run; visible: boolean; views: Map<number, EditorView>; change: (id: number, fields: Partial<Tab>) => void
  scroll: () => void; notify: (message: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const onScroll = useRef(scroll)
  const command = useRef(run)
  command.current = run
  onScroll.current = scroll
  useLayoutEffect(() => {
    const id = tab.id
    const view = createEditor(host.current!, tab.text, {
      slash: slashItems.map(id => ({ label: actions[id][0], run: () => command.current(id) })),
      onChange: text => change(id, { text }),
      onCursor: (line, col) => change(id, { line, col }),
      onScroll: () => onScroll.current(), onMessage: notify,
    })
    views.set(id, view)
    return () => { views.delete(id); view.destroy() }
  }, [tab.id, views, change, notify])
  useLayoutEffect(() => {
    const view = views.get(tab.id)
    if (!visible || !view) return
    view.requestMeasure()
    if (!document.querySelector('dialog[open]')) view.focus()
  }, [visible, tab.id, views])
  return <div className="editor-host" id={'source-' + tab.id} hidden={!visible} ref={host} />
}

function App() {
  const [message, setMessage] = useState('')
  const timer = useRef(0)
  const notify = useCallback((text: string) => {
    clearTimeout(timer.current)
    setMessage(text)
    timer.current = window.setTimeout(() => setMessage(''), 2900)
  }, [])
  const prefsState = usePreferences(notify)
  const { prefs, patch, zoomBy } = prefsState
  const size = prefs.font * prefs.zoom / 100
  const [panel, setPanel] = useState<Panel>(null)
  const docs = useDocuments(notify, !!panel && typeof panel === 'object', prefs.autoSave)
  const { current, change, tabs } = docs
  const { mode } = current
  const reading = mode === 'read'
  const [drawer, setDrawer] = useState(false)
  const [folder, setFolder] = useState<Notebook>()
  const [image, setImage] = useState<{ src: string; alt: string }>()
  const [floating, float] = useState(false)
  const [search, setSearch] = useState(false)
  const sidebar = reading ? drawer || floating : prefs.sidebar
  const positions = useRef(new Map<number, { top: number; line?: number }>()).current
  const pending = useRef<{ line: number; offset: number } | null>(null)
  const [outline, setOutline] = useState(true)
  const [maximized, setMaximized] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const views = useRef(new Map<number, EditorView>()).current
  const preview = useRef<HTMLDivElement>(null)
  const bar = useBookmark(preview, reading ? current.id : 0, current.path, prefs.resume, positions)
  const panes = useRef<HTMLDivElement>(null)
  const suppress = useRef<{ source: string; until: number }>({ source: '', until: 0 })
  const activeView = () => views.get(current.id)!
  const headings = useMemo(() => getHeadings(current.text), [current.text])
  const [seen, setSeen] = useState(1)
  const activeHeading = headings.findLast(h => h.line <= (mode === 'read' ? seen : current.line)) || headings[0]
  const heading = headings.find(h => h.line === current.line)?.level || 0
  const dirty = current.text !== current.saved
  const stats = useMemo(() => {
    const body = current.text.replace(/data:image\/[^;,\s]+;base64,[A-Za-z0-9+/=]+/g, '')
    const words = body.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{Script=Latin}\d]+/gu)?.length || 0
    return { words, lines: current.text.split('\n').length }
  }, [current.text])
  useEffect(() => desktop?.onMaximize(setMaximized), [])
  useEffect(() => {
    if (desktop) return desktop.onFullscreen(setFullscreen)
    const change = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])
  // Keep zoom local to the document. Browser zoom would also resize every toolbar.
  useEffect(() => {
    function wheel(e: WheelEvent) {
      if (!(e.ctrlKey || e.metaKey) || !e.deltaY) return
      e.preventDefault()
      if (document.querySelector('dialog[open]')) return
      zoomBy(e.deltaY < 0 ? 10 : -10)
    }
    window.addEventListener('wheel', wheel, { passive: false, capture: true })
    return () => window.removeEventListener('wheel', wheel, true)
  }, [zoomBy])
  useLayoutEffect(() => {
    const view = views.get(current.id)
    if (view && mode !== 'read') view.requestMeasure()
  }, [views, current.id, size, mode])
  useEffect(() => { document.title = (dirty ? '● ' : '') + current.name + ' - 汐笺' }, [current.name, dirty])
  useLayoutEffect(() => {
    setSearch(false)
    setDrawer(false)
    setSeen(1)
    suppress.current.until = 0
    const page = preview.current!
    if (mode === 'read') {
      const position = positions.get(current.id)
      if (position) page.scrollTop = position.top
      if (position?.line !== undefined && position.line !== current.line) {
        const blocks = page.querySelectorAll<HTMLElement>('[data-line]')
        const block = Array.from(blocks).findLast(el => Number(el.dataset.line) <= current.line)
        if (block) {
          const offset = current.line - Number(block.dataset.line)
          const target = offset > 0 ? block.querySelectorAll('br')[offset - 1] ?? block : block
          target.scrollIntoView({ block: 'center' })
        }
      }
      sync('preview')
      return
    }
    unfold(page)
    if (pending.current) {
      const { line, offset } = pending.current
      pending.current = null
      jumpToLine(activeView(), line, offset)
    }
    if (prefs.sync && mode === 'split') {
      const frame = requestAnimationFrame(() => sync('source'))
      return () => cancelAnimationFrame(frame)
    }
  }, [current.id, mode])
  useEffect(() => {
    for (const id of positions.keys()) if (!views.has(id)) positions.delete(id)
  }, [tabs.length, current.id, views, positions])
  useEffect(() => {
    document.querySelector('.tab-strip [aria-current=true]')?.scrollIntoView({ inline: 'nearest' })
    float(false)
  }, [current.id, reading])
  useEffect(() => {
    if (!reading || panel || image || drawer) return
    const header = document.querySelector('header.titlebar')!
    let show = 0, hide = 0
    function idle() {
      header.classList.remove('idle')
      clearTimeout(hide)
      if (prefs.idle) hide = window.setTimeout(() => {
        if (!document.querySelector('dialog[open], [role=menu], .titlebar:hover')) header.classList.add('idle')
      }, 3500)
    }
    function move(e: globalThis.PointerEvent) {
      idle()
      if (!prefs.hover || e.buttons) return
      const edge = prefs.left ? e.clientX : innerWidth - e.clientX
      if (edge < 7 && e.clientY > 60 && e.clientY < innerHeight - 30) {
        if (!show) show = window.setTimeout(() => float(true), 370)
      } else {
        clearTimeout(show)
        show = 0
        if (edge > Math.max(260, innerWidth * .21)) float(false)
      }
    }
    idle()
    window.addEventListener('pointermove', move)
    window.addEventListener('keydown', idle)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('keydown', idle)
      header.classList.remove('idle')
      clearTimeout(show)
      clearTimeout(hide)
    }
  }, [reading, panel, image, drawer, prefs.hover, prefs.idle, prefs.left])
  async function browse(path?: string) {
    try {
      const next = await desktop?.folder(path)
      if (next) { setFolder(next); setPanel('folder') }
    } catch { notify('无法读取此目录，请检查权限或重新选择文件夹') }
  }
  const notifyError = (error: unknown) => notify(error instanceof Error ? error.message : String(error))
  function sync(source: 'source' | 'preview') {
    const page = preview.current
    const view = activeView()
    if (!page || !view) return
    if (mode === 'read' && source === 'preview') {
      positions.set(current.id, { top: page.scrollTop })
      const top = page.getBoundingClientRect().top + 56
      const anchors = Array.from(page.querySelectorAll<HTMLElement>('[data-anchor]:not([hidden])'))
      const near = anchors.findLast(el => el.getBoundingClientRect().top <= top)
      setSeen(Number(near?.dataset.line || 1))
    }
    if (mode !== 'split' || !prefs.sync) return
    const now = performance.now()
    if (suppress.current.source !== source && now < suppress.current.until) return
    const edit = view.scrollDOM
    const from = source === 'source' ? edit : page
    const to = source === 'source' ? page : edit
    const height = from.scrollHeight - from.clientHeight
    const fraction = height > 1 ? from.scrollTop / height : 0
    suppress.current = { source, until: now + 80 }
    to.scrollTop = fraction * (to.scrollHeight - to.clientHeight)
  }
  function go(line: number) {
    setDrawer(false)
    float(false)
    if (reading && preview.current) unfold(preview.current)
    suppress.current = { source: 'jump', until: performance.now() + 160 }
    if (mode !== 'read') jumpToLine(activeView(), line)
    if (mode !== 'edit') {
      preview.current?.querySelector('[data-anchor][data-line="' + line + '"]')?.scrollIntoView({ block: 'start' })
      setSeen(line)
    }
  }
  function block(kind?: BlockKind, line?: number) {
    if (reading) return
    const view = activeView()
    if (!view) return
    const match = !kind && getBlock(view, line)
    if (match) return setPanel({ id: current.id, input: match, range: { from: match.from, to: match.to } })
    if (!kind) return notify('请将光标放到代码、公式、图表或交互块中')
    const selection = view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)
    setPanel({ id: current.id, input: initialBlock(kind, selection) })
  }
  const run: Run = id => {
    switch (id) {
      case 'new': docs.add(); break
      case 'open': void docs.open().catch(notifyError); break
      case 'save': case 'saveAs': void docs.save(current, id === 'saveAs'); break
      case 'close': void docs.close(current); break
      case 'example': docs.add(true); break
      case 'folder': if (folder) setPanel('folder'); else void browse(); break
      case 'archive': case 'export':
      case 'settings': case 'help': case 'recent': setPanel(id); break
      case 'defaults': void desktop?.defaultApps().catch(notifyError); break
      case 'toggleSidebar':
        if (reading) { setDrawer(!sidebar); float(false) }
        else patch({ sidebar: !prefs.sidebar })
        break
      case 'sync': patch({ sync: !prefs.sync }); break
      case 'minimap': patch({ minimap: !prefs.minimap }); break
      case 'larger': zoomBy(10); break
      case 'smaller': zoomBy(-10); break
      case 'resetZoom': zoomBy(0); break
      case 'fullscreen':
        if (desktop) void desktop.win('fullscreen')
        else if (document.fullscreenElement) void document.exitFullscreen().catch(notifyError)
        else void document.documentElement.requestFullscreen().catch(notifyError)
        break
      case 'read':
        if (!reading) {
          if (!positions.has(current.id)) positions.set(current.id, { top: 0, line: 1 })
          change(current.id, { mode: 'read' })
        }
        break
      case 'edit': case 'split':
        if (!reading) {
          change(current.id, { mode: id })
          patch({ mode: id })
        }
        break
      case 'find':
        if (reading) {
          if (preview.current) unfold(preview.current)
          setSearch(true)
          document.querySelector<HTMLInputElement>('.reading-search input')?.select()
        } else applyAction(activeView(), 'find')
        break
      case 'editBlock': block(); break
      case 'block': block('code'); break
      case 'math-block': case 'svg': case 'mermaid': case 'interactive-html': block(id); break
      default: {
        const view = activeView()
        if (view && !reading) applyAction(view, id)
      }
    }
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.isComposing || e.altKey || panel || image || document.querySelector('dialog[open]')) return
      if (e.ctrlKey && e.key === 'Tab') {
        e.preventDefault()
        const index = tabs.findIndex(t => t.id === current.id)
        docs.select(tabs[(index + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length].id)
        return
      }
      if (e.key === 'Escape' && (search || drawer || floating)) {
        e.preventDefault()
        setSearch(false)
        setDrawer(false)
        float(false)
        return
      }
      if (e.key === 'F11' || (e.key === 'Escape' && fullscreen
        && !document.querySelector('[role=menu], .cm-panel, .cm-tooltip-autocomplete'))) {
        e.preventDefault()
        if (!e.repeat) run('fullscreen')
        return
      }
      if ((e.ctrlKey || e.metaKey) && ['=', '+', '-', '0'].includes(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        zoomBy(e.key === '0' ? 0 : e.key === '-' ? -10 : 10)
        return
      }
      const map: Record<string, Parameters<Run>[0]> = {
        n: 'new', o: 'open', s: 'save', '+s': 'saveAs', w: 'close', ',': 'settings', '\\': 'toggleSidebar',
        '1': 'edit', '2': 'split', '3': 'read', 'enter': 'editBlock', '+k': 'block', f: 'find', h: 'find',
      }
      const id = e.key === 'F1' ? 'help' : (e.ctrlKey || e.metaKey) && map[(e.shiftKey ? '+' : '') + e.key.toLowerCase()]
      if (!id) return
      e.preventDefault()
      e.stopPropagation()
      run(id)
    }
    window.addEventListener('keydown', keys, true)
    return () => window.removeEventListener('keydown', keys, true)
  })
  function drag(e: PointerEvent) {
    const node = e.currentTarget
    node.setPointerCapture(e.pointerId)
    const split = panes.current!.getBoundingClientRect()
    const move = (event: Event) => {
      const ratio = ((event as globalThis.PointerEvent).clientX - split.left) / split.width
      patch({ split: Math.max(27, Math.min(73, ratio * 100)) })
    }
    node.addEventListener('pointermove', move)
    node.addEventListener('lostpointercapture', () => node.removeEventListener('pointermove', move), { once: true })
  }
  const readImage = useCallback(async (src: string) =>
    current.path && desktop ? desktop.readImage(current.path, src) : null, [current.path])
  const link = useCallback((href: string) => {
    if (!/^https?:\/\//i.test(href)) return notify('仅支持网页链接和本文目录锚点')
    if (desktop) void desktop.openExternal(href).catch(() => notify('无法打开链接'))
    else window.open(href, '_blank', 'noopener,noreferrer')
  }, [notify])
  const onTask = useCallback((line: number, checked: boolean) => {
    const view = views.get(current.id)
    if (view) toggleTask(view, line, checked)
  }, [current.id, views])
  const onEditBlock = useCallback((line: number) => {
    const view = views.get(current.id)
    const match = view && getBlock(view, line)
    if (match) setPanel({ id: current.id, input: match, range: { from: match.from, to: match.to } })
  }, [current.id, views])
  const { scene, url: wallpaper } = prefsState
  const style = {
    '--wall-bright': prefs.brightness / 100, '--wall-blur': prefs.blur + 'px',
    '--leading': prefs.leading, '--tracking': prefs.spacing / 100 + 'em',
    '--sheet': prefs.opacity / 100, '--size': size + 'px', '--split': prefs.split + '%',
  } as CSSProperties
  const closePanel = () => setPanel(null)

  return <div className="app" style={style} data-side={prefs.left ? 'left' : 'right'} data-reading={reading}
    data-portrait={!reading && !prefs.left && prefs.sidebar && !!wallpaper} data-coast={scene !== 'custom'} data-kai={prefs.family === 'kai'}
    data-family={prefs.family} data-width={prefs.width} data-scene={scene} data-dark={scene === 'stars' || scene === 'moon'}>
    {wallpaper && <div className="wall" style={{ backgroundImage: 'url("' + wallpaper + '")' }} />}
    <header className="titlebar">
      <div className="brand"><img src="./letter-fox.svg" alt="" /><strong>汐笺</strong></div>
      <MainMenu run={run} checked={[mode, prefs.sync ? 'sync' : '', fullscreen ? 'fullscreen' : '', prefs.minimap ? 'minimap' : '']} />
      {reading && <button className="drawer-toggle" aria-expanded={drawer} onClick={() => run('toggleSidebar')}
        title="文档与目录  Ctrl+\\"><PanelLeft size={15} />目录</button>}
      {tabs.length === 1 ? <div className="filename" title={current.path || current.name}>{dirty && <em />}{current.name}</div> :
        <div className="tab-strip" onWheel={e => { e.currentTarget.scrollLeft += e.deltaY }}>
          {tabs.map(t => <div key={t.id} aria-current={t.id === current.id}>
            <button title={t.path || t.name} onClick={() => docs.select(t.id)}>{t.saved !== t.text && '• '}{t.name}</button>
            <button title="关闭此页" onClick={() => void docs.close(t)}><X size={13}/></button>
          </div>)}
        </div>}
      <div className="win-actions">
        {(!reading || dirty) && <button className="save primary" disabled={docs.busy} title="保存  Ctrl+S" onClick={() => run('save')}><Save size={15} />{docs.busy ? '保存中' : '保存'}</button>}
        {docs.recovery.length > 0 && <button className="recover" onClick={() => setPanel('archive')}>恢复草稿 {docs.recovery.length}</button>}
        {reading && <IconButton icon={NotebookPen} label="批注与摘录" onClick={() => setPanel('notes')} size={16} />}
        {reading && <IconButton icon={Search} label="在文中查找  Ctrl+F" onClick={() => run('find')} size={16} />}
        <IconButton icon={Settings2} label="偏好设置" onClick={() => run('settings')} size={19} />
        <IconButton icon={fullscreen ? Minimize : Maximize} label={fullscreen ? '退出全屏  F11' : '进入全屏  F11'} onClick={() => run('fullscreen')} size={17} />
        {desktop && <div className="window-buttons">
          <IconButton icon={Minus} label="最小化" onClick={() => void desktop.win('minimize')} size={16} />
          {!fullscreen && <IconButton icon={maximized ? Copy : Square} label={maximized ? '还原窗口' : '最大化'} onClick={() => void desktop.win('maximize')} size={14} />}
          <IconButton icon={X} label="关闭窗口" className="window-close" onClick={() => void desktop.win('close')} />
        </div>}
      </div>
    </header>
    <main>
      {sidebar && <aside className="sidebar glass">
        <div className="side-top"><Files size={17} /><b>文档</b>
          <IconButton icon={FolderOpen} label="打开文件" onClick={() => run('open')} />
          <IconButton icon={Plus} label="新建文档" onClick={() => run('new')} size={19} />
          <IconButton icon={PanelLeft} label="收起侧栏" onClick={() => run('toggleSidebar')} size={16} />
        </div>
        <div className="documents">{tabs.map(t =>
          <div key={t.id} className={'doc-row' + (t.id === current.id ? ' selected' : '')}>
            <button onClick={() => docs.select(t.id)} title={t.path || t.name}><FileText size={16} /><span>{t.name}</span></button>
            <button className={'close-doc' + (t.text !== t.saved ? ' dirty' : '')} title="关闭文档" aria-label={'关闭 ' + t.name} onClick={() => void docs.close(t)}><X size={14} /></button>
          </div>)}</div>
        <hr />
        <OutlineTitle open={outline} toggle={() => setOutline(!outline)} count={headings.length} />
        {outline && <div className="toc">
          {headings.length ? headings.map(h =>
            <button className={activeHeading === h ? 'current' : ''} onClick={() => go(h.line)} key={h.line} title={h.text}
              style={{ paddingLeft: 13 + (h.level - 1) * 15 }}><i /><span>{h.text || '无标题'}</span></button>
          ) : <p>设置标题后，目录会自动出现在这里。</p>}
        </div>}
        <div className="side-foot">
          {desktop && <button onClick={() => run('folder')}><FolderOpen size={16} />笔记文件夹<ChevronRight size={15}/></button>}
          {desktop && <button onClick={() => run('recent')}><History size={16} />最近打开<ChevronRight size={15}/></button>}
          <button onClick={() => run('settings')}><Wallpaper size={16} />壁纸与外观<ChevronRight size={15} /></button>
        </div>
      </aside>}
      <div className="work" onPointerDown={() => { if (sidebar && reading) { setDrawer(false); float(false) } }}>
        {reading && search && <ReadingSearch page={preview} close={() => setSearch(false)} />}
        {!reading && <Toolbar run={run} mode={mode} heading={heading} sidebar={prefs.sidebar} />}
        <div className={'panes ' + mode} ref={panes}>
          <section className="pane glass source" hidden={mode === 'read'}>
            <div className="pane-title"><CodeXml size={18} /><b>Markdown</b>
              <button className="edit-block" title="编辑当前块  Ctrl+Enter" onClick={() => run('editBlock')}><PencilLine size={15} />编辑当前块</button>
              <IconButton icon={Search} label="查找和替换" onClick={() => run('find')} size={16} />
            </div>
            <div className="pane-body">
              {tabs.map(tab => <Editor key={tab.id} tab={tab} run={run} change={change} views={views}
                visible={tab.id === current.id && mode !== 'read'} scroll={() => tab.id === current.id && sync('source')} notify={notify}/>)}
              {prefs.minimap && mode !== 'read' && <Minimap views={views} id={current.id} text={current.text} size={size} />}
            </div>
          </section>
          {mode === 'split' && <div className="sash" title="拖动调整分栏，双击复位" role="separator" aria-label="调整分栏" aria-orientation="vertical"
            onPointerDown={drag} onDoubleClick={() => patch({ split: 48 })} />}
          <section className="pane glass result" hidden={mode === 'edit'}>
            <div className="pane-title"><BookOpen size={18} /><b>实时预览</b>
              {mode === 'split' && <button className={'sync' + (prefs.sync ? ' enabled' : '')} aria-pressed={prefs.sync}
                title={prefs.sync ? '关闭同步滚动' : '开启同步滚动'} onClick={() => run('sync')}>
                {prefs.sync ? <Link2 size={16} /> : <Link2Off size={16} />}同步滚动</button>}
            </div>
            <div className="pane-body">
              <div id="preview" ref={preview} onClick={event => {
                const target = event.target
                if (target instanceof HTMLImageElement && !target.closest('a,button')) setImage({ src: target.src, alt: target.alt })
              }} onScroll={() => sync('preview')} onDoubleClick={event => {
                if (!reading || event.button !== 0) return
                const pos = sourcePosition(event, activeView().state.doc)
                if (!pos) return
                positions.set(current.id, { top: event.currentTarget.scrollTop, line: pos.line })
                pending.current = pos
                window.getSelection()?.removeAllRanges()
                change(current.id, { mode: prefs.mode === 'edit' ? 'edit' : 'split' })
              }}>
                {mode !== 'edit' && <Preview collapsible={reading} text={current.text} key={current.id} allowInteractive={prefs.interactive}
                  onTask={reading ? undefined : onTask} onLink={link} resolveImage={readImage} onEditBlock={reading ? undefined : onEditBlock} />}
                {!current.text && <p className="blank-preview">{reading ? '双击此处，写下第一行。' : '在编辑区写下第一行，预览会显示在这里。'}</p>}
              </div>
              {prefs.minimap && mode === 'read' && <Minimap views={views} id={current.id} text={current.text} size={size * 1.1875 * prefs.leading / 1.9} preview={preview} />}
            </div>
          </section>
        </div>
      </div>
    </main>
    {reading && <div className="progress-line" ref={bar} />}
    {reading && <Notes key={current.id + current.path} page={preview} tab={current} opened={panel === 'notes'} close={closePanel} notify={notify}/>}
    {image && <Lightbox {...image} close={() => setImage(undefined)} />}
    <footer className="status">
      {reading && <><span className="read-state"><BookOpen size={14} />阅读</span><span>双击正文编辑</span></>}
      {(!reading || dirty) && <span className="save-state">{dirty ? <em /> : <Check size={15} />}{dirty ? '有未保存的更改' : current.demo ? '示例文档' : current.path ? '已保存' : '本地文档'}</span>}
      <span>{stats.words} 字</span><span>{stats.lines} 行</span>
      <span className="cursor">{reading ? activeHeading?.text : `第 ${current.line} 行，第 ${current.col} 列`}</span>
      <button className="zoom-status" title="Ctrl + 滚轮缩放正文，点击恢复 100%" onClick={() => zoomBy(0)}><Search size={13} />{prefs.zoom}%</button>
      {!reading && <><i /><span>UTF-8{current.bom ? ' BOM' : ''}</span><span>{current.eol}</span><i /><span><ChevronsUpDown size={13} />Markdown</span></>}
    </footer>
    {message && <div className="toast" role="status">{message}</div>}
    {panel === 'archive' && <Archive docs={docs} close={closePanel} />}
    {panel === 'export' && <ExportPanel tab={current} close={closePanel} notify={notify} resolveImage={readImage}/>}
    {panel === 'folder' && folder && <FolderPanel key={folder.path} root={folder} close={closePanel} load={browse} open={path => {
      void desktop?.folderFile(path).then(files => { docs.receive(files); closePanel() }).catch(notifyError)
    }}/>}
    {panel === 'settings' && <Settings preferences={prefsState} close={closePanel} />}
    {panel === 'recent' && <Recent files={docs.recents} open={p => void docs.open(p)} clear={docs.clearRecent} close={closePanel} />}
    {panel === 'help' && <Help close={closePanel} />}
    {panel && typeof panel === 'object' && <BlockPanel initial={panel.input} editing={!!panel.range} allowed={prefs.interactive}
      close={closePanel} apply={input => {
        const view = views.get(panel.id)
        if (view) {
          docs.select(panel.id)
          applyBlock(view, input, panel.range)
        }
        closePanel()
      }} />}
  </div>
}

export default App
