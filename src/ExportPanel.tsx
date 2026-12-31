import { useRef, useState } from 'react'
import { Modal } from './controls'
import type { Tab } from './documents'
import { Preview } from './preview'
import styles from './preview/preview.css?inline'
import { parseMarkdown, fenceKind, type MarkdownNode } from './preview/markdown'

function interactiveSources(nodes: MarkdownNode[]): string[] {
  return nodes.flatMap(({ token, children }) =>
    token.type === 'fence' && fenceKind(token.info) === 'interactive-html' ? [token.content] : interactiveSources(children))
}

async function printable(host: HTMLElement, tab: Tab) {
  const end = Date.now() + 15000
  while (Array.from(host.querySelectorAll('.md-placeholder,.md-image-error')).some(el => el.textContent?.startsWith('正在'))) {
    if (Date.now() > end) throw new Error('图表尚未绘制完成，请稍后重试')
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  const article = host.querySelector('.markdown-body')!.cloneNode(true) as HTMLElement
  const sources = interactiveSources(parseMarkdown(tab.text).blocks)
  for (const placeholder of article.querySelectorAll('.md-placeholder')) {
    const pre = document.createElement('pre')
    pre.textContent = sources.shift() || placeholder.textContent
    placeholder.replaceWith(pre)
  }
  article.querySelectorAll('button,iframe,script,.katex-html').forEach(node => node.remove())
  article.querySelectorAll('img').forEach(img => { img.loading = 'eager'; img.referrerPolicy = 'no-referrer' })
  article.querySelectorAll('input').forEach(input => input.toggleAttribute('checked', input.checked))
  article.querySelectorAll<HTMLElement>('[data-anchor]').forEach(node => node.id = node.dataset.anchor!)
  article.querySelectorAll('a').forEach(a => {
    if (!/^(https?:|#)/i.test(a.getAttribute('href') || '')) a.removeAttribute('href')
  })
  const title = document.createElement('title')
  title.textContent = tab.name
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">${title.outerHTML}
<style>${styles}
:root{--ink:#20344a;--line:#c9d6e3;--muted:#55697e;--accent:#2574a9;--blue:#246caa;--code-bg:#f6f8fa}
*{box-sizing:border-box}body{margin:0;background:white;font:17px 'Segoe UI','Microsoft YaHei',sans-serif}
article{max-width:1080px;margin:auto;padding:48px 6%}h1,h2,h3,h4,h5,h6{break-after:avoid}
img,tr,blockquote,.md-equation{break-inside:avoid}.markdown-body .md-block>pre{white-space:pre-wrap;overflow-wrap:anywhere}
.markdown-body .md-diagram{max-height:none}.markdown-body table{overflow-wrap:anywhere;table-layout:fixed}
@page{margin:16mm}@media print{body{font-size:11pt}article{padding:0}.markdown-body .md-table,.markdown-body .md-block{overflow:visible}}
</style></head><body>${article.outerHTML}</body></html>`
}

export function ExportPanel({ tab, close, notify, resolveImage }: {
  tab: Tab; close: () => void; notify: (text: string) => void; resolveImage: (src: string) => Promise<string | null>
}) {
  const host = useRef<HTMLDivElement>(null)
  const [format, set] = useState('pdf')
  const [busy, working] = useState(false)
  const [error, fail] = useState('')
  async function save() {
    working(true)
    fail('')
    try {
      if (await window.desktop!.exportFile(tab.name, format, await printable(host.current!, tab))) {
        notify('已导出 ' + format.toUpperCase())
        close()
      }
    } catch (error) { fail(String(error).split('Error: ').pop() || '导出失败') }
    finally { working(false) }
  }
  return <Modal title="导出文档" close={() => { if (!busy) close() }}>
    <div className="setting-nav">{['pdf','html','png'].map(f =>
      <button key={f} disabled={busy} aria-pressed={format === f} onClick={() => set(f)}>{f === 'png' ? 'PNG 长图' : f.toUpperCase()}</button>)}</div>
    <div className="guide"><h3>{tab.name}</h3>
      <p>导出完整正文，使用白底排版。壁纸和个人批注不随文件导出。交互页面以源码展示，远程图片需要联网。</p>
      {format === 'png' && <p>长图最多约 20,000 像素高，较长的文档建议使用 PDF。</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    <div ref={host} className="print-copy" aria-hidden="true">
      <Preview text={tab.text} allowInteractive={false} resolveImage={resolveImage}/>
    </div>
    <footer><button disabled={busy} onClick={close}>取消</button>
      <button disabled={busy} className="primary" onClick={save}>{busy ? '正在准备…' : '选择保存位置'}</button></footer>
  </Modal>
}
