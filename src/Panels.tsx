import { useEffect, useState } from 'react'
import { Check, ChevronRight, FileText, ImagePlus, MonitorCog, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react'
import { Modal, blockLabels } from './controls'
import { serializeBlock, type BlockInput, type BlockKind } from './editor'
import { Preview } from './preview'
import { defaults, type usePreferences } from './preferences'

const templates: Record<BlockKind, string> = {
  code: 'const message = "海风从这里经过"\nconsole.log(message)',
  'math-block': 'e^{i\\pi} + 1 = 0',
  mermaid: 'flowchart LR\n  A[灵感] --> B[写作]\n  B --> C[预览]\n  C --> D[保存]',
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 140">\n  <rect width="360" height="140" rx="14" fill="#daefff"/>\n  <circle cx="263" cy="50" r="24" fill="#ffbe78"/>\n  <path d="M0 94 Q80 65 165 96 T360 81 V140 H0" fill="#68b1e5"/>\n</svg>',
  'interactive-html': `<!doctype html>
<html lang="zh-CN">
<style>
  body { font: 16px system-ui; text-align: center; padding: 24px; color: #215990 }
  button { border: none; border-radius: 24px; padding: 12px 24px; background: #2478c8; color: white; cursor: pointer }
</style>
<p>收到了 <strong id="count">0</strong> 封来信</p>
<button id="send">寄一封信</button>
<script>
  let n = 0
  document.querySelector('#send').onclick = () => {
    document.querySelector('#count').textContent = ++n
  }
</script>
</html>`,
}

export function initialBlock(kind: BlockKind, selection: string): BlockInput {
  return { kind, content: selection || templates[kind], lang: kind === 'code' ? (selection ? '' : 'javascript') : kind === 'interactive-html' ? 'interactive' : kind }
}
export function BlockPanel({ initial, editing, close, apply, allowed }: {
  initial: BlockInput; editing: boolean; close: () => void; apply: (input: BlockInput) => void; allowed: boolean
}) {
  const [input, setInput] = useState(initial)
  const [preview, setPreview] = useState(serializeBlock(initial))
  const [rev, setRev] = useState(0)
  useEffect(() => {
    const id = setTimeout(() => setPreview(serializeBlock(input)), 230)
    return () => clearTimeout(id)
  }, [input])
  const isCode = input.kind === 'code'
  const isHtml = input.kind === 'interactive-html'
  const height = /(?:^|\s)height=(\d+)(?:\s|$)/i.exec(input.lang)?.[1]
  function updateHeight(value: string) {
    const base = input.lang.replace(/\s+(?:height=\S+|autoheight)(?=\s|$)/gi, '')
    setInput({ ...input, lang: base + (value ? ' height=' + value : '') })
  }
  return <Modal title={(editing ? '编辑' : '插入') + ' · ' + blockLabels[input.kind]} close={close} wide>
    <div className="block-layout">
      <section>
        <div className="panel-caption"><b>源码</b>
          {isCode && <input aria-label="代码语言" className="language" value={input.lang} placeholder="语言，如 html"
            onChange={e => setInput({ ...input, lang: e.target.value })} list="languages" />}
          {isHtml && <label className="height-field">高度
            <input type="number" className="language" aria-label="交互块高度" min={120} max={1200} placeholder="自动"
              value={height || ''} onChange={e => updateHeight(e.target.value.replace(/\D/g, '').slice(0,4))}
              onBlur={() => { if (height) updateHeight(String(Math.min(1200, Math.max(120, +height)))) }} />
          </label>}
          <datalist id="languages">{['html','javascript','typescript','python','css','json','bash','cpp','java','rust','sql','markdown'].map(l => <option key={l}>{l}</option>)}</datalist>
          <button onClick={() => setInput(editing ? initial : initialBlock(input.kind, ''))}>{editing ? '恢复源码' : '填入示例'}</button>
        </div>
        <textarea autoFocus spellCheck={false} aria-label="块源码" value={input.content}
          onFocus={e => { if (!editing && e.currentTarget.value === templates[initial.kind]) e.currentTarget.select() }}
          onChange={e => setInput({ ...input, content: e.target.value })}
          onKeyDown={e => {
            if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); apply(input) }
          }} />
      </section>
      <section>
        <div className="panel-caption"><b>{isCode ? '源码预览' : '实时预览'}</b>
          <button onClick={() => { setPreview(serializeBlock(input)); setRev(rev + 1) }}><RotateCcw size={14} />重新预览</button></div>
        <div className="block-preview"><Preview key={rev} text={preview} allowInteractive={allowed} /></div>
      </section>
    </div>
    <p className="block-note"><ShieldCheck size={16} />{isHtml
      ? (allowed ? '粘贴自包含 HTML。脚本仅在隔离预览中运行，无法加载外部资源。' : '交互 HTML 已停用，可在偏好设置中开启。')
      : isCode ? '代码块只展示源码。需要运行 HTML 时，请插入「交互 HTML」块。'
      : '检查右侧预览后应用到正文。按 Ctrl + Enter 也可以应用。'}</p>
    <footer><button onClick={close}>取消</button><button className="primary" onClick={() => apply(input)}><Check size={16} />应用到正文</button></footer>
  </Modal>
}

type StylePrefs = ReturnType<typeof usePreferences>
export function Settings({ close, preferences }: { close: () => void; preferences: StylePrefs }) {
  const { prefs, patch, choose, url } = preferences
  return <Modal title="偏好设置" close={close}>
    <div className="settings">
      <h3>工作区壁纸</h3>
      <div className="wall-options">
        <button data-current={prefs.wallpaper === 'coast'} onClick={() => patch({ wallpaper: 'coast' })}>
          <img src="./coast.png" />晴日海岸
        </button>
        <button data-current={prefs.wallpaper === 'none'} onClick={() => patch({ wallpaper: 'none' })}>
          <span className="plain" />纯色
        </button>
        {url && <button data-current={prefs.wallpaper === 'custom'} onClick={() => patch({ wallpaper: 'custom' })}><img src={url} />本地壁纸</button>}
        <label className="upload"><ImagePlus size={22} />选择图片<input type="file" accept=".jpeg,.jpg,.png,.webp,.avif" onChange={e => {
          const file = e.target.files?.[0]
          if (file) void choose(file)
          e.target.value = ''
        }} /></label>
      </div>
      {url && <button className="flat-link" onClick={() => void choose(null)}><Trash2 size={14} />移除本地壁纸副本</button>}
      <label>面板不透明度<input type="range" min="36" max="100" value={prefs.opacity} onChange={e => patch({ opacity: +e.target.value })} /><output>{prefs.opacity}%</output></label>
      <label>正文字号<input type="range" min="12" max="24" value={prefs.font} onChange={e => patch({ font: +e.target.value })} /><output>{prefs.font} px</output></label>
      <label>阅读时使用楷体<input type="checkbox" checked={prefs.kai} onChange={e => patch({ kai: e.target.checked })} /></label>
      <label>分栏同步滚动<input type="checkbox" checked={prefs.sync} onChange={e => patch({ sync: e.target.checked })} /></label>
      <label>显示文档缩略图<input type="checkbox" checked={prefs.minimap} onChange={e => patch({ minimap: e.target.checked })} /></label>
      <label>将文档侧栏放在左侧<input type="checkbox" checked={prefs.left} onChange={e => patch({ left: e.target.checked })} /></label>
      <label>允许交互 HTML 在隔离框内运行<input type="checkbox" checked={prefs.interactive} onChange={e => patch({ interactive: e.target.checked })} /></label>
      {window.desktop && <div className="default-setting"><button className="flat-link" onClick={() => void window.desktop?.defaultApps()}><MonitorCog size={17}/>设置默认打开方式<ChevronRight size={14} /></button>
        <p>安装汐笺后，在 Windows 默认应用中搜索 .md，选择「汐笺」。</p></div>}
    </div>
    <footer><button onClick={() => patch(defaults)}><RotateCcw size={15}/>恢复默认</button><button className="primary" onClick={close}>完成</button></footer>
  </Modal>
}

export function Help({ close }: { close: () => void }) {
  return <Modal title="使用指南" close={close}><div className="guide">
    <h3>从阅读到写作</h3><p>打开文件先阅读。选字复制、按 Ctrl + F 查找或点击目录都能留在原页。双击正文开始编辑，点击「阅读」或按 Ctrl + 3 回到阅读。</p>
    <p>按 Ctrl + N 新建，Ctrl + O 打开，也可以直接拖入 Markdown 文件。Ctrl + S 保存，Ctrl + Shift + S 另存为。</p>
    <h3>全屏与缩放</h3><p>按 F11 切换全屏，Esc 退出全屏。按住 Ctrl 滚动鼠标滚轮可以缩放正文，按 Ctrl + 0 复位。点击右侧缩略图或拖动高亮框即可快速定位。</p>
    <h3>标题与目录</h3><p>将光标放在一行文字中，点击工具栏的标题级别，选择正文或 H1 到 H6。目录会自动更新，点击条目即可跳转。</p>
    <h3>预览与交互</h3><p>编辑时按 Ctrl + 1 看源码，Ctrl + 2 打开分栏。点击分栏预览中的任务框可更改完成状态，拖动分隔线可调节分栏宽度。</p>
    <p>点击「插入块」可添加代码、公式、Mermaid、SVG 或交互 HTML。在已有块内按 Ctrl + Enter 可重新编辑。</p>
    <p>普通 HTML 代码块只显示源码。要运行自包含页面，请选择「交互 HTML」，粘贴源码，预览后点击「应用到正文」。打开陌生文档前可在偏好设置中关闭交互。</p>
    <h3>文档和图片</h3><p>使用 UTF-8 文档。本地图片请放在文档目录或其子目录中，使用相对路径引用。也可插入 HTTPS 图片链接。</p>
  </div><footer><button className="primary" onClick={close}>知道了</button></footer></Modal>
}

export function Recent({ close, files, open, clear }: { close: () => void; files: DesktopRecent[]; open: (path: string) => void; clear: () => void }) {
  return <Modal title="最近打开" close={close}>
    <div className="recents">{!files.length ? <p>打开或保存文档后，文件会列在这里。</p> :
      files.map(file => <button key={file.path} onClick={() => { close(); open(file.path) }}>
        <FileText size={19} /><span>{file.name}<small title={file.path}>{file.path}</small></span>
      </button>)}</div>
    <footer><button disabled={!files.length} onClick={clear}><Trash2 size={15} />清空记录</button><button className="primary" onClick={close}>完成</button></footer>
  </Modal>
}
