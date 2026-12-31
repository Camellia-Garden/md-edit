import { autocompletion } from '@codemirror/autocomplete'
import { EditorState } from '@codemirror/state'
import {
  EditorView, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter,
  highlightSpecialChars, keymap, lineNumbers, type KeyBinding,
} from '@codemirror/view'
import {
  defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory, redo, undo,
} from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { formatAction, taskChange, type EditorAction } from './actions'
import { editorTheme } from './theme'
import { imageInput, imageLabels } from './images'

export type { EditorAction } from './actions'
export { applyBlock, getBlock, serializeBlock, type BlockInput, type BlockKind, type EditorBlock } from './blocks'

type EditorCallbacks = {
  slash?: { label: string; run: () => void }[]
  onChange: (text: string) => void
  onCursor: (line: number, column: number) => void
  onScroll?: () => void
  onMessage?: (message: string) => void
}

export function applyAction(view: EditorView, action: EditorAction) {
  if (action === 'find') {
    openSearchPanel(view)
    return
  }
  if (action === 'undo') undo(view)
  else if (action === 'redo') redo(view)
  else view.dispatch({
    ...formatAction(view.state, action),
    annotations: isolateHistory.of('full'), userEvent: 'input.format', scrollIntoView: true,
  })
  view.focus()
}

export function toggleTask(view: EditorView, line: number, checked: boolean) {
  const update = taskChange(view.state, line, checked)
  if (update) view.dispatch({ ...update, userEvent: 'input.task', annotations: isolateHistory.of('full') })
}

export function jumpToLine(view: EditorView, line: number, offset = 0) {
  const { doc } = view.state
  const target = doc.line(Math.max(1, Math.min(doc.lines, line)))
  const anchor = target.from + Math.min(target.length, Math.max(0, offset))
  view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'start', yMargin: 18 }) })
  view.focus()
}

function binding(key: string, action: EditorAction): KeyBinding {
  return { key, run: view => { applyAction(view, action); return true } }
}

const shortcuts = [
  { key: 'Mod-Shift-z', run: redo, preventDefault: true },
  binding('Mod-b', 'bold'), binding('Mod-i', 'italic'), binding('Mod-Shift-x', 'strike'),
  binding('Mod-k', 'link'), binding('Mod-h', 'find'), binding('Mod-Alt-0', 'paragraph'),
  ...Array.from({ length: 6 }, (_, i) => binding(`Mod-Alt-${i + 1}`, `h${i + 1}` as EditorAction)),
]
// The desktop shell owns these shortcuts for editing and inserting blocks.
const editingKeys = defaultKeymap.filter(({ key }) => key !== 'Mod-Enter' && key !== 'Shift-Mod-k')

const chinese = EditorState.phrases.of({
  'Go to line': '跳转到行', go: '前往', Find: '查找', Replace: '替换为',
  next: '下一个', previous: '上一个', all: '全选', 'match case': '区分大小写',
  regexp: '正则', 'by word': '全词匹配', replace: '替换', 'replace all': '全部替换',
  close: '关闭', 'current match': '当前匹配', 'on line': '所在行',
  'replaced match on line $': '已替换第 $ 行的匹配项', 'replaced $ matches': '已替换 $ 处',
})

export function createEditor(parent: HTMLElement, text: string, callbacks: EditorCallbacks): EditorView {
  return new EditorView({
    parent,
    doc: text,
    extensions: [
      EditorState.tabSize.of(2), EditorState.allowMultipleSelections.of(true),
      EditorView.lineWrapping, editorTheme, chinese, imageLabels, imageInput(callbacks.onMessage),
      EditorView.contentAttributes.of({ 'aria-label': 'Markdown 源码', spellcheck: 'false' }),
      lineNumbers(), highlightActiveLineGutter(), highlightActiveLine(),
      drawSelection(), dropCursor(), highlightSpecialChars(), history(), highlightSelectionMatches(),
      markdown({ base: markdownLanguage, codeLanguages: languages, completeHTMLTags: false }),
      search({ top: true }),
      autocompletion({ activateOnTypingDelay: 60, override: [context => {
        const line = context.state.doc.lineAt(context.pos)
        const match = /^\s*\/(\S*)$/.exec(line.text.slice(0, context.pos - line.from))
        if (!match || !callbacks.slash || /^(?:\/|\*)/.test(match[1])) return null
        const from = context.pos - match[1].length
        return { from, options: callbacks.slash.map(({ label, run }, index) => ({
          label, boost: 40 - index, type: 'keyword',
          apply(view, _completion, start, end) {
            view.dispatch({ changes: { from: start - 1, to: end, insert: '' }, selection: { anchor: start - 1 }, userEvent: 'input.complete' })
            run()
          },
        })) }
      }] }),
      keymap.of([...shortcuts, ...searchKeymap, ...historyKeymap, ...editingKeys, indentWithTab]),
      EditorView.updateListener.of(update => {
        if (update.docChanged) callbacks.onChange(update.state.doc.toString())
        if (update.docChanged || update.selectionSet) {
          const head = update.state.selection.main.head
          const line = update.state.doc.lineAt(head)
          callbacks.onCursor(line.number, head - line.from + 1)
        }
      }),
      EditorView.domEventHandlers({ scroll() { callbacks.onScroll?.() } }),
    ],
  })
}
