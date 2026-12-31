import { createElement, Fragment, memo, useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { fold, unfold } from '../Section'
import { ChevronDown, ImageOff } from 'lucide-react'
import { EditButton, FencedBlock, Formula } from './blocks'
import { fenceKind, parseMarkdown, plainText, type MarkdownNode } from './markdown'

export type PreviewProps = {
  text: string
  collapsible?: boolean
  onTask?: (line: number, checked: boolean) => void
  onLink?: (href: string) => void
  resolveImage?: (src: string) => Promise<string | null>
  onEditBlock?: (line: number) => void
  allowInteractive?: boolean
}

const Image = memo(function Image({ src, alt, title, resolve }: {
  src: string; alt: string; title?: string; resolve?: PreviewProps['resolveImage']
}) {
  const direct = /^(?:https:\/\/|data:image\/(?:png|jpeg|webp|gif|avif|svg\+xml)[;,])/i.test(src)
  const [local, setLocal] = useState<string | null>()
  const [failed, setFailed] = useState<string>()
  useEffect(() => {
    if (direct || !resolve) return
    let active = true
    resolve(src).then(url => { if (active) setLocal(url || null) })
      .catch(() => { if (active) setLocal(null) })
    return () => { active = false }
  }, [src, direct, resolve])
  const url = direct ? src : local
  if (!url || failed === url) {
    const waiting = !direct && resolve && local === undefined
    return <span className="md-image-error" title={src}>
      <ImageOff size={15} />{waiting ? '正在读取图片…' : alt || '无法读取图片'}
    </span>
  }
  return <img src={url} referrerPolicy="no-referrer" alt={alt} title={title}
    loading="lazy" onError={() => setFailed(url)} />
})

function followLink(event: MouseEvent<HTMLAnchorElement>, href: string, open?: PreviewProps['onLink']) {
  event.preventDefault()
  if (!href.startsWith('#')) {
    open?.(href)
    return
  }
  const root = event.currentTarget.closest('.markdown-body')
  let target = href.slice(1)
  try { target = decodeURIComponent(target) } catch { /* Literal percent in an anchor. */ }
  const headings = root?.querySelectorAll<HTMLElement>('[data-anchor]')
  const found = Array.from(headings || []).find(el => el.dataset.anchor === target.toLowerCase())
  if (found && root && found.closest('[hidden]')) unfold(root)
  found?.scrollIntoView({ block: 'start' })
}

function renderNodes(nodes: MarkdownNode[], props: PreviewProps, top = false): ReactNode {
  const occurrence = new Map<string, number>()
  return nodes.map(({ token, children, task, anchor }) => {
    const { type, content, tag } = token
    const line = token.map ? token.map[0] + 1 : undefined
    const location = { 'data-line': line }
    // Paragraphs inserted above a live example should not reload the sandbox.
    const kind = type === 'fence' ? fenceKind(token.info) : type
    const order = occurrence.get(kind) || 0
    occurrence.set(kind, order + 1)
    const key = kind + order
    const body = children.length ? renderNodes(children, props) : null
    switch (type) {
      case 'text': return content
      case 'hardbreak':
      case 'softbreak': return <br key={key} />
      case 'hr': return <hr key={key} {...location} />
      case 'code_inline': return <code key={key}>{content}</code>
      case 'math_inline': return <Formula key={key} source={content} />
      case 'math_block': return <div key={key} className="md-equation-shell" {...location}>
        <Formula source={content} block />
        {props.onEditBlock && <EditButton onClick={() => props.onEditBlock?.(line!)} />}
      </div>
      case 'fence':
      case 'code_block':
        return <FencedBlock key={key} source={content} line={line || 1} info={type === 'fence' ? token.info : ''}
          onEditBlock={type === 'fence' ? props.onEditBlock : undefined} allowInteractive={props.allowInteractive} />
      case 'link_open': {
        const href = String(token.attrGet('href') || '')
        return <a key={key} href={href} title={String(token.attrGet('title') || href)}
          onClick={e => followLink(e, href, props.onLink)} onAuxClick={e => e.preventDefault()}>{body}</a>
      }
      case 'image': {
        const src = String(token.attrGet('src') || '')
        return <Image key={src.startsWith('data:') ? key : key + src} src={src} title={String(token.attrGet('title') || '') || undefined}
          alt={plainText(children)} resolve={props.resolveImage} />
      }
      case 'heading_open':
        if (!props.collapsible || !top) return createElement(tag, { key, ...location, 'data-anchor': anchor }, body)
        return createElement(tag, { key, ...location, 'data-anchor': anchor, 'aria-label': plainText(children) },
          <button className="fold" aria-expanded="true" aria-label="折叠或展开章节" title="折叠或展开章节"
            onClick={event => fold(event.currentTarget)}><ChevronDown size={15}/></button>, body)
      case 'list_item_open':
        if (task === undefined) return <li key={key} {...location}>{body}</li>
        return <li key={key} {...location} className={'md-task' + (task ? ' md-done' : '')}>
          <input type="checkbox" checked={task} disabled={!props.onTask}
            aria-label={plainText(children).trim() || '任务'}
            onChange={event => props.onTask?.(line!, event.target.checked)} />
          {body}
        </li>
      case 'ordered_list_open':
        return <ol key={key} start={Number(token.attrGet('start')) || undefined} {...location}>{body}</ol>
      case 'table_open':
        return <div key={key} className="md-table" {...location}><table>{body}</table></div>
      case 'th_open':
      case 'td_open': {
        const style = token.attrGet('style')
        const textAlign = style === 'text-align:right' ? 'right' : style === 'text-align:center' ? 'center' : 'left'
        return createElement(tag, { key, style: { textAlign } }, body)
      }
      case 'inline': return <Fragment key={key}>{body}</Fragment>
      default:
        return token.hidden || !tag
          ? <Fragment key={key}>{body || content}</Fragment>
          : createElement(tag, { key, ...location }, body)
    }
  })
}

export const Preview = memo(function Preview(props: PreviewProps) {
  const { blocks } = parseMarkdown(props.text)
  return <article className="markdown-body">{renderNodes(blocks, props, true)}</article>
})
