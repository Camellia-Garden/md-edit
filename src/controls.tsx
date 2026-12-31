import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type MouseEvent, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  Bold, Italic, Strikethrough, List, ListOrdered, ListChecks, Quote, Table2, Link2, Image, Code, Sigma,
  Undo2, Redo2, Search, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6, Pilcrow,
  SquareCode, ChartNoAxesCombined, PenTool, AppWindow, Radical, PencilLine, Check, X,
  FilePlus2, FolderOpen, Save, SaveAll, FileX, Settings2, PanelLeft, Columns2, SquarePen, BookOpen,
  ListTree, Ellipsis, ChevronDown, CircleHelp, MonitorCog, FileText, RefreshCw, History, type LucideIcon,
  Maximize, Map, ZoomIn, ZoomOut, RotateCcw,
} from 'lucide-react'
import type { EditorAction, BlockKind } from './editor'
import type { Mode } from './preferences'

export const blockLabels: Record<BlockKind, string> = {
  code: '代码块', 'math-block': '公式块', mermaid: 'Mermaid', svg: 'SVG', 'interactive-html': '交互 HTML',
}

type Command = EditorAction | 'block' | 'editBlock' | 'math-block' | 'mermaid' | 'svg' | 'interactive-html'
  | 'new' | 'open' | 'save' | 'saveAs' | 'close' | 'settings' | 'toggleSidebar' | 'sync'
  | 'folder' | 'archive' | 'export' | 'help' | 'example' | 'defaults' | 'recent' | 'fullscreen' | 'minimap' | 'larger' | 'smaller' | 'resetZoom' | Mode
export type Run = (key: Command) => void
type Item = [string, LucideIcon, string?]
export const actions: Record<Command, Item> = {
  paragraph: ['正文', Pilcrow, 'Ctrl+Alt+0'], h1: ['大标题', Heading1, 'Ctrl+Alt+1'],
  h2: ['小标题', Heading2, 'Ctrl+Alt+2'], h3: ['次级标题', Heading3, 'Ctrl+Alt+3'],
  h4: ['标题 H4', Heading4, 'Ctrl+Alt+4'], h5: ['标题 H5', Heading5, 'Ctrl+Alt+5'], h6: ['标题 H6', Heading6, 'Ctrl+Alt+6'],
  bold: ['粗体', Bold, 'Ctrl+B'], italic: ['斜体', Italic, 'Ctrl+I'], strike: ['删除线', Strikethrough, 'Ctrl+Shift+X'],
  bullet: ['无序列表', List], ordered: ['有序列表', ListOrdered], task: ['任务列表', ListChecks],
  quote: ['引用', Quote], table: ['表格', Table2], link: ['链接', Link2, 'Ctrl+K'], image: ['图片', Image],
  code: ['行内代码', Code], math: ['行内公式', Sigma], block: ['代码块', SquareCode, 'Ctrl+Shift+K'],
  'math-block': ['公式块', Radical], mermaid: ['Mermaid', ChartNoAxesCombined], svg: ['SVG', PenTool],
  'interactive-html': ['交互 HTML', AppWindow], editBlock: ['编辑当前块', PencilLine, 'Ctrl+Enter'],
  undo: ['撤销', Undo2, 'Ctrl+Z'], redo: ['重做', Redo2, 'Ctrl+Y'], find: ['查找和替换', Search, 'Ctrl+F'],
  new: ['新建文档', FilePlus2, 'Ctrl+N'], open: ['打开文件', FolderOpen, 'Ctrl+O'], save: ['保存', Save, 'Ctrl+S'],
  saveAs: ['另存为', SaveAll, 'Ctrl+Shift+S'], close: ['关闭文档', FileX, 'Ctrl+W'],
  settings: ['偏好设置', Settings2, 'Ctrl+,'], toggleSidebar: ['切换侧栏', PanelLeft, 'Ctrl+\\'],
  sync: ['同步滚动', RefreshCw], edit: ['源码', SquarePen, 'Ctrl+1'], split: ['分栏', Columns2, 'Ctrl+2'],
  read: ['阅读', BookOpen, 'Ctrl+3'], help: ['使用指南', CircleHelp, 'F1'], example: ['打开示例文档', FileText],
  folder: ['打开笔记文件夹', FolderOpen], archive: ['草稿与历史', History], export: ['导出文档', SaveAll],
  defaults: ['设置默认打开方式', MonitorCog], recent: ['最近打开', History],
  fullscreen: ['全屏', Maximize, 'F11'], minimap: ['文档缩略图', Map],
  larger: ['放大正文', ZoomIn, 'Ctrl++'], smaller: ['缩小正文', ZoomOut, 'Ctrl+−'], resetZoom: ['重置缩放', RotateCcw, 'Ctrl+0'],
}
export type MenuList = (Command | '-')[]

const headers: MenuList = ['paragraph', 'h1', 'h2', 'h3', '-', 'h4', 'h5', 'h6']
const blocks: MenuList = ['block', 'math-block', 'mermaid', 'svg', 'interactive-html', '-', 'editBlock']
const menus: Record<string, MenuList> = {
  文件: ['new', 'open', ...(globalThis.window?.desktop ? ['folder' as const, 'recent' as const] : []), 'archive', '-', 'save', 'saveAs', ...(globalThis.window?.desktop ? ['export' as const] : []), '-', 'close'],
  编辑: ['undo', 'redo', '-', 'find', '-', 'bold', 'italic', 'strike', 'bullet', 'ordered', 'task', 'quote'],
  插入: ['link', 'image', 'table', 'code', 'math', '-', ...blocks],
  视图: ['edit', 'split', 'read', '-', 'fullscreen', 'toggleSidebar', 'minimap', 'sync', '-', 'larger', 'smaller', 'resetZoom', '-', 'settings'],
  帮助: ['help', 'example', ...(globalThis.window?.desktop ? ['defaults' as const] : [])],
}

export function IconButton({ icon: Icon, label, onClick, active = false, size = 17, className = '' }: {
  icon: LucideIcon; label: string; onClick: () => void; active?: boolean; size?: number; className?: string
}) {
  return <button type="button" title={label} aria-label={label} className={'icon ' + className + (active ? ' active' : '')}
    onClick={onClick}><Icon size={size} /></button>
}

function Popover({ title, children, items, run, checked = [], className = '' }: {
  title: string; children: ReactNode; items: MenuList; run: Run; checked?: string[]; className?: string
}) {
  const [rect, setRect] = useState<DOMRect>()
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!rect) return
    const close = () => setRect(undefined)
    const outside = (e: Event) => {
      if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) close()
    }
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') { close(); button.current?.focus() }
    }
    const el = menu.current!
    if (el.getBoundingClientRect().bottom > innerHeight - 8) el.style.top = Math.max(6, innerHeight - el.offsetHeight - 10) + 'px'
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    window.addEventListener('keydown', escape)
    window.addEventListener('resize', close)
    window.addEventListener('blur', close)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('keydown', escape)
      window.removeEventListener('resize', close)
      window.removeEventListener('blur', close)
    }
  }, [rect])
  function keys(e: KeyboardEvent) {
    if (!['ArrowDown','ArrowUp'].includes(e.key)) return
    e.preventDefault()
    const entries = Array.from(menu.current!.querySelectorAll('button'))
    const index = entries.indexOf(document.activeElement as HTMLButtonElement)
    entries[(index + (e.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length].focus()
  }
  return <>
    <button type="button" ref={button} aria-label={title} title={title} aria-expanded={!!rect} aria-haspopup="menu"
      className={className} onClick={(e: MouseEvent) => setRect(rect ? undefined : e.currentTarget.getBoundingClientRect())}
      onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setRect(e.currentTarget.getBoundingClientRect()); requestAnimationFrame(() => menu.current?.querySelector('button')?.focus()) } }}>
      {children}
    </button>
    {rect && createPortal(<div className="menu" role="menu" ref={menu} onKeyDown={keys}
      style={{ top: rect.bottom + 6, left: Math.min(innerWidth - 258, rect.left) }}>
      {items.map((id, i) => {
        if (id === '-') return <hr key={i} />
        const [label, Icon, hint] = actions[id]
        return <button type="button" key={id} role="menuitem" onClick={() => { setRect(undefined); run(id) }}>
          <Icon size={16} /><span>{label}</span>{checked.includes(id) ? <Check size={15} /> : <kbd>{hint}</kbd>}
        </button>
      })}
    </div>, document.body)}
  </>
}

const readingMenus: Record<string, MenuList> = {
  文件: menus.文件,
  视图: ['toggleSidebar', 'minimap', 'fullscreen', '-', 'larger', 'smaller', 'resetZoom', '-', 'settings'],
  帮助: menus.帮助,
}

export function MainMenu({ run, checked }: { run: Run; checked: string[] }) {
  return <nav className="main-menu">{Object.entries(checked.includes('read') ? readingMenus : menus).map(([label, list]) =>
    <Popover key={label} title={label} items={list} run={run} checked={checked}>{label}</Popover>)}</nav>
}

export function Toolbar({ run, heading, mode, sidebar }: { run: Run; heading: number; mode: Mode; sidebar: boolean }) {
  const format = (list: Command[]) => list.map(id => {
    const [name, Icon, hint] = actions[id]
    return <IconButton key={id} label={name + (hint ? '  ' + hint : '')} icon={Icon} onClick={() => run(id)} size={18} />
  })
  const current = headers.filter(k => k !== '-')[heading] || 'paragraph'
  return <div className="toolbar glass" role="toolbar" aria-label="格式工具栏">
    <div className="tools">
      {!sidebar && <><IconButton icon={PanelLeft} label="展开侧栏" onClick={() => run('toggleSidebar')} /><i /></>}
      <span className="toolset history-tools">{format(['undo','redo'])}<i /></span>
      <Popover title="标题级别" items={headers} run={run} checked={[current]} className="head-select">
        {actions[current][0]}<ChevronDown size={14} />
      </Popover>
      <i />{format(['bold','italic','strike'])}
      <span className="toolset list-tools"><i />{format(['bullet','ordered','task','quote'])}</span>
      <span className="toolset insert-tools"><i />{format(['link','image','table'])}</span>
      <span className="toolset code-tools"><i />{format(['code','math'])}</span>
      <i />
      <Popover title="插入块" className="block-select" items={blocks} run={run}><SquareCode size={18} /><span>插入块</span><ChevronDown size={13} /></Popover>
      <Popover title="更多格式" className="icon overflow-button" run={run}
        items={['undo','redo','-','bullet','ordered','task','quote','-','link','image','table','code','math','editBlock']}><Ellipsis size={18} /></Popover>
    </div>
    <div className="modes">{(['edit','split','read'] as const).map(key => {
      const [name, Icon, hint] = actions[key]
      return <button key={key} type="button" title={name + '  ' + hint} aria-label={name} aria-pressed={mode === key} onClick={() => run(key)}>
        <Icon size={16} /><span>{name}</span>
      </button>
    })}</div>
  </div>
}

export function OutlineTitle({ open, count, toggle }: { open: boolean; count: number; toggle: () => void }) {
  return <button className="section-label" onClick={toggle} aria-expanded={open}><ListTree size={18} />文章目录
    <small>{count}</small><ChevronDown className={open ? '' : 'rotated'} size={15} /></button>
}

export function Modal({ title, children, close, wide = false }: {title: string; children: ReactNode; close: () => void; wide?: boolean}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog ref={ref} className={wide ? 'wide' : ''} aria-label={title} onCancel={e => { e.preventDefault(); close() }}
    onClick={e => { if (e.target === e.currentTarget && !wide) close() }}>
    <div className="modal-base">
      <header><h2>{title}</h2><IconButton icon={X} label="关闭面板" onClick={close} /></header>
      {children}
    </div>
  </dialog>
}
