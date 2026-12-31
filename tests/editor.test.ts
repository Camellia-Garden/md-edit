import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { formatAction, taskChange } from '../src/editor/actions'
import { blockAt, blockChange, serializeBlock } from '../src/editor/blocks'
import { imageIssue, imageLabels, imageMarkdown } from '../src/editor/images'
import { getHeadings, parseMarkdown } from '../src/preview/markdown'

function state(doc: string, anchor = 0, head = doc.length) {
  return EditorState.create({ doc, selection: { anchor, head } })
}

function format(editor: EditorState, action: Parameters<typeof formatAction>[1]) {
  return editor.update(formatAction(editor, action)).state
}

function selected(editor: EditorState) {
  const { from, to } = editor.selection.main
  return editor.sliceDoc(from, to)
}

test('光标在行中时设置 H1 至 H6，目录、光标及正文转换保持一致', () => {
  let editor = state('海风\n潮起潮落\n日出', 5, 5)
  for (const action of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const) {
    editor = format(editor, action)
    assert.deepEqual(getHeadings(editor.doc.toString()), [{ text: '潮起潮落', level: Number(action[1]), line: 2 }])
    assert.equal(editor.sliceDoc(editor.selection.main.head, editor.selection.main.head + 2), '潮落')
  }
  assert.equal(format(editor, 'paragraph').doc.toString(), '海风\n潮起潮落\n日出')
})

test('转换下划线标题时移除下划线，保留原本的水平分隔线', () => {
  assert.equal(format(state('标题\n===\n正文', 1, 1), 'h3').doc.toString(), '### 标题\n正文')
  assert.equal(format(state('标题\n---\n正文', 1, 1), 'paragraph').doc.toString(), '标题\n正文')
  assert.equal(format(state('## 标题 ##\n---\n正文', 4, 4), 'h1').doc.toString(), '# 标题 ##\n---\n正文')
  assert.equal(format(state('## 标题 ##', 4, 4), 'paragraph').doc.toString(), '标题')
  assert.equal(format(state('    缩进', 5, 5), 'h2').doc.toString(), '## 缩进')
})

test('整行选区不包含下一行，列表和引用可切换、可取消', () => {
  let editor = state('甲\n乙\n丙', 0, 4)
  editor = format(editor, 'ordered')
  assert.equal(editor.doc.toString(), '1. 甲\n2. 乙\n丙')
  editor = format(editor, 'bullet')
  assert.equal(editor.doc.toString(), '- 甲\n- 乙\n丙')
  editor = format(editor, 'task')
  assert.equal(editor.doc.toString(), '- [ ] 甲\n- [ ] 乙\n丙')
  editor = format(editor, 'quote')
  assert.equal(editor.doc.toString(), '> - [ ] 甲\n> - [ ] 乙\n丙')
  editor = format(format(editor, 'quote'), 'task')
  assert.equal(editor.doc.toString(), '甲\n乙\n丙')
})

test('预览任务勾选仅改动指定行的方框', () => {
  const initial = state('> 1. [X] 收拾\n> 2. [ ] 出发\n普通 [ ] 文本')
  const next = initial.update(taskChange(initial, 2, true)!).state
  assert.equal(next.doc.toString(), '> 1. [X] 收拾\n> 2. [x] 出发\n普通 [ ] 文本')
  assert.equal(taskChange(next, 2, true), null)
  assert.equal(taskChange(next, 3, false), null)
  assert.equal(taskChange(next, 4, false), null)
  assert.equal(next.update(taskChange(next, 1, false)!).state.doc.line(1).text, '> 1. [ ] 收拾')
})

test('行内标记可切换，保留选区与首尾空格', () => {
  for (const [action, marker] of [['bold', '**'], ['italic', '*'], ['strike', '~~'], ['math', '$']] as const) {
    const editor = format(state('  写作  '), action)
    assert.equal(editor.doc.toString(), '  ' + marker + '写作' + marker + '  ')
    assert.equal(selected(editor), '写作')
    assert.equal(format(editor, action).doc.toString(), '  写作  ')
  }
  const code = format(state('a`b'), 'code')
  assert.equal(code.doc.toString(), '``a`b``')
  assert.equal(format(code, 'code').doc.toString(), 'a`b')
})

test('插入链接、图片和表格时选中待编辑位置，支持粘贴制表符表格', () => {
  const link = format(state('海边'), 'link')
  assert.equal(link.doc.toString(), '[海边](https://)')
  assert.equal(selected(link), 'https://')
  const image = format(state('./images/sea.webp'), 'image')
  assert.equal(image.doc.toString(), '![图片描述](./images/sea.webp)')
  assert.equal(selected(image), '图片描述')
  const table = format(state('时间\t潮位\n清晨\t1.2m'), 'table')
  assert.equal(table.doc.toString(), '| 时间 | 潮位 |\n| --- | --- |\n| 清晨 | 1.2m |')
  assert.equal(selected(table), '时间')
})

test('普通 HTML 及嵌套的交互围栏均为源码，不能通过语言框启用交互', () => {
  const content = '```interactive-html\n<script>alert(1)</script>\n```'
  for (const lang of ['html', 'INTERACTIVE-HTML', '  interactive-html x', 'interactive-`html', 'interactive height=280', 'svg', 'mermaid']) {
    const source = serializeBlock({ kind: 'code', lang, content })
    const parsed = parseMarkdown(source).blocks
    assert.equal(parsed.length, 1)
    const block = blockAt(state(source), 3)
    assert.equal(block?.kind, 'code')
    assert.equal(block?.content, content)
  }
})

test('插入与更新各类块保持上下文、换行和缩进，起止行也能定位', () => {
  for (const kind of ['code', 'svg', 'mermaid', 'interactive-html', 'math-block'] as const) {
    const initial = state('前文后文', 2, 2)
    const editor = initial.update(blockChange(initial, { kind, lang: 'html', content: 'A\r\nB' })).state
    assert.equal(blockAt(editor, 1), null)
    const block = blockAt(editor, 3)!
    assert.equal(block.kind, kind)
    assert.equal(block.content, 'A\nB')
    assert.deepEqual(blockAt(editor, 6), block)
    assert.equal(blockAt(editor, 8), null)
    const result = editor.update(blockChange(editor, { ...block, content: 'C' }, block)).state
    assert.equal(blockAt(result, 4)?.content, 'C')
    assert.equal(result.doc.line(1).text, '前文')
    assert.equal(result.doc.line(7).text, '后文')
  }
  const quoted = state('> - ~~~js\n>   old\n>   ~~~')
  const block = blockAt(quoted, 2)!
  const updated = quoted.update(blockChange(quoted, { ...block, content: 'new' }, block)).state
  assert.equal(updated.doc.toString(), '> - ```js\n>   new\n>   ```')
})

test('单行与多行公式可编辑，误粘贴的额外结束符不会让后续内容运行', () => {
  assert.equal(blockAt(state('$$ E=mc^2 $$'), 1)?.content, 'E=mc^2')
  const formula = (content: string) => serializeBlock({ kind: 'math-block', lang: '', content })
  assert.equal(formula('$$a+b$$'), '$$\na+b\n$$')
  const escaped = formula('a\n$$\n```interactive-html\n<script></script>\n```')
  assert.equal(parseMarkdown(escaped).blocks.length, 1)
  assert.equal(blockAt(state(escaped), 3)?.kind, 'code')
})

test('博客交互块保留高度参数，方括号公式块在引用中更新时保留缩进', () => {
  const original = state('~~~interactive height=320\n<button>开始</button>\n~~~')
  const found = blockAt(original, 2)!
  assert.equal(found.kind, 'interactive-html')
  assert.match(serializeBlock(found), /^\x60{3}interactive height=320\n/)
  const input = state('> \\[\n> x^2\n> \\]')
  const formula = blockAt(input, 2)!
  assert.equal(formula.from, 2)
  const result = input.update(blockChange(input, { ...formula, content: '\\[ x+y \\]' }, formula)).state
  assert.equal(result.doc.toString(), '> $$\n> x+y\n> $$')
})

test('光标在已有块内时，新块紧随其后，原围栏保持完整', () => {
  const initial = state('```js\nlet x = 1\n```\n后文', 7, 7)
  const added = initial.update(blockChange(initial, {
    kind: 'code', lang: '', content: '```interactive-html\n<button>演示</button>\n```',
  })).state
  assert.equal(blockAt(added, 2)?.content, 'let x = 1')
  assert.equal(blockAt(added, 6)?.kind, 'code')
  assert.deepEqual(parseMarkdown(added.doc.toString()).blocks.map(node => node.token.type),
    ['fence', 'fence', 'paragraph_open'])
})

test('内嵌图片限制类型、大小和数量，文件名不能变成 Markdown 语法', () => {
  const image = new File(['example'], '海边.png', { type: 'image/png' })
  assert.equal(imageIssue([image]), undefined)
  assert.match(imageIssue([new File(['<svg/>'], '海边.svg', { type: 'image/svg+xml' })])!, /SVG/)
  assert.match(imageIssue(Array(17).fill(image))!, /16/)
  assert.match(imageIssue([new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'a.gif', { type: 'image/gif' })])!, /5 MiB/)
  const markup = imageMarkdown('海边](https://example.org)![.png', 'data:image/png;base64,AAAA')
  const tokens = parseMarkdown(markup).blocks[0].children[0].children
  assert.equal(tokens.length, 1)
  assert.equal(tokens[0].token.type, 'image')
  assert.equal(tokens[0].token.attrGet('src'), 'data:image/png;base64,AAAA')
})

test('长图片地址以短标签显示，保留原始 Markdown，编辑其他段落后定位正确', () => {
  const url = 'data:image/jpeg;base64,' + 'A'.repeat(7_000_000)
  const markup = imageMarkdown('海岸.jpg', url)
  let editor = EditorState.create({ doc: '首行\n' + markup + '\n末行', extensions: [imageLabels] })
  assert.equal(editor.field(imageLabels).size, 1)
  editor = editor.update({ changes: { from: 0, insert: '序言\n' } }).state
  const match = editor.field(imageLabels).iter()
  assert.equal(editor.sliceDoc(match.from, match.to), url)
  assert.equal(editor.doc.line(3).text, markup)
  editor = editor.update({ changes: { from: match.from, to: match.to, insert: './海岸.jpg' } }).state
  assert.equal(editor.field(imageLabels).size, 0)
  assert.equal(editor.doc.line(3).text, '![海岸](./海岸.jpg)')
})
