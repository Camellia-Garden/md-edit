import { StateField, type Range, type Text } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'

const maxBytes = 5 * 1024 * 1024
const formats = /^image\/(?:png|jpeg|gif|webp)$/

export function imageIssue(files: File[]): string | undefined {
  if (files.some(file => !formats.test(file.type))) return '支持 PNG、JPEG、GIF 和 WebP 图片。SVG 请使用 SVG 块。'
  if (files.some(file => !file.size)) return '无法插入空图片。'
  if (files.length > 16 || files.reduce((sum, file) => sum + file.size, 0) > maxBytes) {
    return '每次最多嵌入 16 张图片，合计不超过 5 MiB。较大图片可使用相对路径。'
  }
}

export function imageMarkdown(name: string, url: string) {
  const alt = name.replace(/\.[^.]+$/, '').replace(/[\r\n\\[\]!`*~_$<>]/g, ' ').trim() || '图片'
  return `![${alt}](${url})`
}

function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reader.onabort = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function imageInput(report?: (message: string) => void) {
  function insert(view: EditorView, list?: FileList, point?: number) {
    const files = Array.from(list ?? [])
    if (!files.some(file => file.type.startsWith('image/'))) return false
    const issue = imageIssue(files)
    if (issue) {
      report?.(issue)
      return true
    }
    const { doc, selection } = view.state
    const from = point ?? selection.main.from
    const to = point ?? selection.main.to
    void Promise.all(files.map(readImage)).then(images => {
      if (!view.dom.isConnected) return
      if (!doc.eq(view.state.doc)) {
        report?.('读取图片时正文已更改，请重新插入。')
        return
      }
      // The image toolbar action leaves the destination selected for pasting.
      const destination = images.length === 1 && from !== to && doc.sliceString(to, to + 1) === ')' &&
        /!\[[^\]\n]*\]\($/.test(doc.sliceString(Math.max(0, from - 1024), from))
      const insert = destination ? images[0] : images.map((url, i) => imageMarkdown(files[i].name, url)).join('\n\n')
      view.dispatch({
        changes: { from, to, insert }, selection: { anchor: from + insert.length },
        userEvent: 'input.paste', scrollIntoView: true,
      })
      view.focus()
    }).catch(() => report?.('图片读取失败，请重新选择文件。'))
    return true
  }
  return EditorView.domEventHandlers({
    paste(event, view) { return insert(view, event.clipboardData?.files) },
    drop(event, view) {
      if (!event.dataTransfer?.files.length) return false
      const point = view.posAtCoords({ x: event.clientX, y: event.clientY })
      return insert(view, event.dataTransfer.files, point ?? undefined)
    },
  })
}

// Store standard Markdown on disk, but keep multi-megabyte URLs out of the DOM.
class ImageLabel extends WidgetType {
  constructor(readonly label: string) { super() }
  eq(other: ImageLabel) { return this.label === other.label }
  toDOM() {
    const span = document.createElement('span')
    span.className = 'cm-embedded-image'
    span.textContent = this.label
    span.title = '图片已嵌入文档，复制 Markdown 时会保留完整图片数据。'
    return span
  }
}

function labels(doc: Text, from: number, to: number) {
  const result: Range<Decoration>[] = []
  const pattern = /data:image\/(png|jpeg|gif|webp);base64,([a-z0-9+/]+=*)/gi
  let offset = from
  for (const line of doc.iterLines(doc.lineAt(from).number, doc.lineAt(to).number + 1)) {
    for (const match of line.matchAll(pattern)) {
      if (match[2].length < 64) continue
      const start = offset + match.index
      const bytes = match[2].length * .75 - (match[2].endsWith('==') ? 2 : match[2].endsWith('=') ? 1 : 0)
      const kb = Math.ceil(bytes / 1024)
      const widget = new ImageLabel(`内嵌 ${match[1].toUpperCase()} · ${kb} KB`)
      result.push(Decoration.replace({ widget }).range(start, start + match[0].length))
    }
    offset += line.length + 1
  }
  return result
}

export const imageLabels = StateField.define<DecorationSet>({
  create: ({ doc }) => Decoration.set(labels(doc, 0, doc.length)),
  update(value, tr) {
    if (!tr.docChanged) return value
    const { newDoc } = tr
    let from = newDoc.length, to = 0
    tr.changes.iterChangedRanges((_a, _b, start, end) => {
      from = Math.min(from, start)
      to = Math.max(to, end)
    })
    from = newDoc.lineAt(from).from
    to = newDoc.lineAt(to).to
    return value.map(tr.changes).update({
      filterFrom: from, filterTo: to, filter: (a, b) => b <= from || a >= to,
      add: labels(newDoc, from, to),
    })
  },
  provide: field => [
    EditorView.decorations.from(field),
    EditorView.atomicRanges.of(view => view.state.field(field)),
  ],
})
