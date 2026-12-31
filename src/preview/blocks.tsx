import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, CodeXml, Copy, PencilLine, TriangleAlert, Play, RotateCcw, Square } from 'lucide-react'
import hljs from 'highlight.js/lib/common'
import katex from 'katex'
import { fenceKind } from './markdown'

type BlockProps = {
  source: string
  line: number
  info: string
  onEditBlock?: (line: number) => void
  allowInteractive?: boolean
}

function BlockError({ title, detail }: { title: string; detail: string }) {
  return <div className="md-error">
    <strong><TriangleAlert size={15} />{title}</strong>
    <pre>{detail.slice(0, 600)}</pre>
  </div>
}

export const Formula = memo(function Formula({ source, block = false }: { source: string; block?: boolean }) {
  try {
    const html = katex.renderToString(source, {
      displayMode: block, throwOnError: true, strict: 'ignore', trust: false, maxSize: 30, maxExpand: 800,
    })
    return block
      ? <div className="md-equation" dangerouslySetInnerHTML={{ __html: html }} />
      : <span dangerouslySetInnerHTML={{ __html: html }} />
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return block
      ? <BlockError title="公式有误" detail={message} />
      : <code className="md-invalid-math" title={message}>{'$' + source + '$'}</code>
  }
})

const Code = memo(function Code({ language, source }: { language: string; source: string }) {
  if (source.length < 100_000 && hljs.getLanguage(language)) {
    try {
      const html = hljs.highlight(source, { language, ignoreIllegals: true }).value
      return <pre><code dangerouslySetInnerHTML={{ __html: html }} /></pre>
    } catch {
      // A malformed language hint must still leave the original code readable.
    }
  }
  return <pre><code>{source}</code></pre>
})

function svgUrl(svg: string) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

// Keep SVG in an image document. Its markup, styles and handlers never enter the app DOM.
const StaticSvg = memo(function StaticSvg({ source }: { source: string }) {
  const [failed, setFailed] = useState<string>()
  const result = useMemo(() => {
    if (/<!ENTITY/i.test(source)) return { error: '不支持含实体声明的 SVG。' }
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
    const issue = doc.querySelector('parsererror')
    if (issue || doc.documentElement.localName !== 'svg') {
      return { error: issue?.textContent || '请提供完整的 <svg>…</svg>。' }
    }
    const root = doc.documentElement
    const namespace = 'http://www.w3.org/2000/svg'
    if (root.namespaceURI && root.namespaceURI !== namespace) return { error: 'SVG 命名空间有误。' }
    if (!root.namespaceURI) root.setAttribute('xmlns', namespace)
    return { url: svgUrl(new XMLSerializer().serializeToString(root)) }
  }, [source])
  if (result.error || failed === source) {
    return <BlockError title="无法显示 SVG" detail={result.error || '请检查 SVG 的尺寸与格式。'} />
  }
  return <img className="md-diagram" src={result.url} alt="SVG 图形" onError={() => setFailed(source)} />
})

async function loadMermaid() {
  const mermaid = (await import('mermaid')).default
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    htmlLabels: false,
    maxTextSize: 50_000,
    maxEdges: 500,
    secure: ['secure', 'securityLevel', 'startOnLoad', 'suppressErrorRendering', 'maxTextSize',
      'maxEdges', 'dompurifyConfig', 'themeCSS', 'htmlLabels'],
    theme: 'base',
    fontFamily: '"Segoe UI", "Microsoft YaHei UI", sans-serif',
    themeVariables: {
      darkMode: false, background: '#f8fbff', primaryColor: '#e0effe',
      primaryBorderColor: '#72a8d2', primaryTextColor: '#263e5a',
      secondaryColor: '#fbe6ef', tertiaryColor: '#d5f3f4', lineColor: '#5389be',
      textColor: '#263e5a', edgeLabelBackground: '#f4f8ff',
    },
  })
  return mermaid
}

let engine: ReturnType<typeof loadMermaid> | undefined
let nextDiagram = 0
const Diagram = memo(function Diagram({ source }: { source: string }) {
  const [result, setResult] = useState<{ url?: string; error?: string }>({})
  useEffect(() => {
    let active = true
    const timer = window.setTimeout(async () => {
      const host = document.createElement('div')
      host.className = 'md-render-host'
      try {
        const mermaid = await (engine ??= loadMermaid())
        if (!active) return
        document.body.appendChild(host)
        const { svg } = await mermaid.render('mdDiagram' + ++nextDiagram, source, host)
        if (active) setResult({ url: svgUrl(svg) })
      } catch (error) {
        if (active) setResult({ error: error instanceof Error ? error.message : String(error) })
      } finally {
        host.remove()
      }
    }, 130)
    return () => { active = false; clearTimeout(timer) }
  }, [source])
  if (result.error) return <BlockError title="无法绘制 Mermaid 图表" detail={result.error} />
  return result.url
    ? <img className="md-diagram" src={result.url} alt="Mermaid 图表" />
    : <p className="md-placeholder">正在绘制图表…</p>
})

const framePolicy = [
  "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'",
  'img-src data: blob:', 'media-src data: blob:', 'font-src data:', "base-uri 'none'",
  "form-action 'none'", "connect-src 'none'", "frame-src 'none'", "worker-src 'none'",
].join('; ')

export function interactiveDocument(source: string) {
  // No shared origin, network, storage or Electron API. Only a bounded display height is accepted.
  return `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${framePolicy}"><meta name="referrer" content="no-referrer">
<script>
addEventListener('DOMContentLoaded', () => {
  new ResizeObserver(() => {
    const bottom = document.body.getBoundingClientRect().bottom;
    const margin = parseFloat(getComputedStyle(document.body).marginBottom) || 0;
    parent.postMessage({ mdFrameHeight: Math.ceil(bottom + margin) }, '*');
  }).observe(document.body);
});
</script>
${source.replace(/^\s*<!doctype\s+html\s*>/i, '')}`
}

const Interactive = memo(function Interactive({ source, info }: { source: string; info: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(240)
  const fixed = Number(/(?:^|\s)height=(\d{1,4})(?:\s|$)/i.exec(info)?.[1])
  useEffect(() => {
    if (fixed) return
    function receive(event: MessageEvent) {
      if (!frame.current || event.source !== frame.current.contentWindow) return
      const value = event.data?.mdFrameHeight
      if (Number.isFinite(value)) setHeight(Math.min(1200, Math.max(120, value)))
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [fixed])
  const doc = useMemo(() => interactiveDocument(source), [source])
  return <iframe ref={frame} title="交互 HTML" sandbox="allow-scripts" referrerPolicy="no-referrer"
    className="md-interactive" style={{ height: fixed ? Math.min(1200, Math.max(120, fixed)) : height }} srcDoc={doc} />
})

function CopyButton({ source }: { source: string }) {
  const [status, setStatus] = useState<'复制源码' | '已复制' | '复制失败'>('复制源码')
  useEffect(() => {
    if (status === '复制源码') return
    const timeout = window.setTimeout(() => setStatus('复制源码'), 1500)
    return () => window.clearTimeout(timeout)
  }, [status])
  return <button type="button" title={status} aria-label={status} onClick={async () => {
    try {
      await navigator.clipboard.writeText(source)
      setStatus('已复制')
    } catch { setStatus('复制失败') }
  }}>
    {status === '已复制' ? <Check size={14} /> : <Copy size={14} />}
    {status === '复制失败' && <span>{status}</span>}
  </button>
}

export function EditButton({ onClick }: { onClick: () => void }) {
  return <button type="button" title="编辑当前块" aria-label="编辑当前块" onClick={onClick}>
    <PencilLine size={14} />
  </button>
}

export function FencedBlock({ source, info, line, allowInteractive = true, onEditBlock }: BlockProps) {
  const kind = fenceKind(info)
  const [stopped, setStopped] = useState(false)
  const [revision, setRevision] = useState(0)
  const lang = info.trim().split(/\s+/, 1)[0]
  let label = lang || '纯文本'
  let content: ReactNode
  switch (kind) {
    case 'svg':
      label = 'SVG'
      content = <StaticSvg source={source} />
      break
    case 'mermaid':
      label = 'Mermaid'
      content = <Diagram source={source} />
      break
    case 'interactive-html':
      label = '交互 HTML'
      content = !allowInteractive ? <p className="md-placeholder">交互 HTML 已停用</p>
        : stopped ? <p className="md-placeholder">已停止运行</p>
        : <Interactive key={revision} source={source} info={info} />
      break
    default:
      content = <Code source={source} language={lang.toLowerCase()} />
  }
  return <div className="md-block" data-line={line}>
    <div className="md-block-bar">
      <CodeXml size={15} /><span>{label}</span>
      {kind === 'interactive-html' && allowInteractive && <>
        {!stopped && <button title="重新运行" aria-label="重新运行" onClick={() => setRevision(revision + 1)}><RotateCcw size={14}/></button>}
        <button title={stopped ? '运行' : '停止'} aria-label={stopped ? '运行' : '停止'} onClick={() => setStopped(!stopped)}>
          {stopped ? <Play size={14}/> : <Square size={13}/>}
        </button>
      </>}
      {onEditBlock && <EditButton onClick={() => onEditBlock(line)} />}
      <CopyButton source={source} />
    </div>
    {content}
  </div>
}
