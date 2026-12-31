import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { Preview, type PreviewProps } from '../src/preview/Preview'
import { fenceKind, getHeadings, parseMarkdown } from '../src/preview/markdown'

function render(text: string, props: Partial<PreviewProps> = {}) {
  const html = renderToStaticMarkup(<Preview text={text} {...props} />)
  return new JSDOM(html).window.document
}

test('目录提取正确行号与纯文本，支持重复标题和下划线标题', () => {
  const text = [
    '# **早**安 [海风](https://example.org) `A`', '## 蓝色', '', '## 蓝色',
    '', '```md', '# 示例', '```', '', '> ###### 书签', '', '第二天', '======',
  ].join('\r\n')
  assert.deepEqual(getHeadings(text), [
    { level: 1, text: '早安 海风 A', line: 1 },
    { level: 2, text: '蓝色', line: 2 },
    { level: 2, text: '蓝色', line: 4 },
    { level: 6, text: '书签', line: 10 },
    { level: 1, text: '第二天', line: 12 },
  ])
  const document = render(text)
  assert.deepEqual([...document.querySelectorAll('h2')].map(node => node.dataset.anchor), ['蓝色', '蓝色-1'])
  assert.equal(document.querySelector('h6')?.dataset.line, '10')
})

test('嵌套任务列表保留原行号和勾选状态，转义方括号仍为文本', () => {
  const document = render('- [x] 早餐\n  - [ ] 咖啡\n- [X] **出发**\n\n[ ] 普通文字', { onTask() {} })
  const boxes = [...document.querySelectorAll('input')]
  assert.deepEqual(boxes.map(node => [node.closest('li')?.dataset.line, node.checked, node.disabled]), [
    ['1', true, false], ['2', false, false], ['3', true, false],
  ])
  assert.equal(document.querySelector('strong')?.textContent, '出发')
  assert.equal(document.querySelector('article > p')?.textContent, '[ ] 普通文字')
  assert.equal(render('- \\[ ] 文本').querySelector('input'), null)
})

test('行内与块级公式忽略金额、转义美元符号和代码中的标记', () => {
  const text = [
    '花费 $10 到 $20。\\$x$ 和 `$y$`，只渲染 $z^2$。', '', '$$E = mc^2$$',
    '', '$$', '\\frac{a}{b}', '$$', '', '```tex', '$$c$$', '```', '', '$$未结束',
  ].join('\n')
  const document = render(text)
  assert.equal(document.querySelectorAll('.katex').length, 3)
  assert.equal(document.querySelectorAll('.katex-display').length, 2)
  assert.deepEqual(parseMarkdown(text).blocks.filter(n => n.token.type === 'math_block').map(n => n.token.map),
    [[2, 3], [4, 7]])
  assert.match(document.querySelector('article')!.textContent!, /\$\$未结束/)
  assert.ok(render('$$\\badCommand$$').querySelector('.md-error'))
})

test('兼容博客的圆括号、方括号公式分隔符，保留起始标记和行号，代码优先', () => {
  const text = [
    '行内 \\( a^2 + b^2 \\) 与 $c^2$，源码 `\\(a\\)`。', '',
    '\\[ E = mc^2 \\]', '', '\\[', '\\frac{1}{2}', '\\]', '', '$$d$$',
    '', '```tex', '\\[a\\]', '\\(b\\)', '```', '', '    \\[c\\]', '', '\\\\(d\\\\)',
  ].join('\n')
  const { blocks } = parseMarkdown(text)
  const inline = blocks[0].children[0].children.filter(n => n.token.type === 'math_inline')
  assert.deepEqual(inline.map(n => [n.token.markup, n.token.content.trim()]), [['\\(', 'a^2 + b^2'], ['$', 'c^2']])
  assert.deepEqual(blocks.filter(n => n.token.type === 'math_block').map(n => [n.token.markup, n.token.content, n.token.map]), [
    ['\\[', 'E = mc^2', [2, 3]], ['\\[', '\\frac{1}{2}', [4, 7]], ['$$', 'd', [8, 9]],
  ])
  const document = render(text)
  assert.equal(document.querySelectorAll('.katex').length, 5)
  assert.equal(document.querySelectorAll('.katex-display').length, 3)
  assert.equal(document.querySelector('code')?.textContent, '\\(a\\)')
  assert.equal(render('\\[x$$\n\n\\(a$').querySelectorAll('.katex').length, 0)
})

test('博客 interactive 别名复用交互 HTML 沙箱，普通 html 和相似名称始终显示源码', () => {
  assert.equal(fenceKind('interactive height=280'), 'interactive-html')
  assert.equal(fenceKind('interactive-html'), 'interactive-html')
  assert.equal(fenceKind('interactive-example'), 'code')
  assert.equal(fenceKind('html interactive'), 'code')
  const text = '```interactive height=280\n<button>开始</button>\n```'
  const document = render(text)
  assert.equal(document.querySelector('iframe')?.getAttribute('sandbox'), 'allow-scripts')
  assert.equal(render(text, { allowInteractive: false }).querySelector('iframe'), null)
})

test('只有交互 HTML 创建脚本沙箱，停用后不加载沙箱', () => {
  const code = '<script>window.example=1</script><img src=x onerror="alert(1)">'
  const text = [
    code, '', '```html', code, '```', '', '```javascript', code, '```', '',
    '```interactive-html', code, '```',
  ].join('\n')
  const document = render(text)
  assert.equal(document.querySelectorAll('script, img').length, 0)
  assert.equal(document.querySelectorAll('iframe').length, 1)
  assert.equal(document.querySelector('pre')?.textContent?.trim(), code)
  const frame = document.querySelector('iframe')!
  assert.equal(frame.getAttribute('sandbox'), 'allow-scripts')
  assert.match(frame.srcdoc, /default-src 'none'/)
  assert.match(frame.srcdoc, /form-action 'none'/)
  assert.match(frame.srcdoc, /connect-src 'none'/)
  assert.ok(frame.srcdoc.endsWith(code + '\n'))
  assert.equal(render(text, { allowInteractive: false }).querySelector('iframe'), null)
})

test('SVG 仅生成静态图片，格式损坏时提示错误', () => {
  const { window } = new JSDOM()
  Object.assign(globalThis, { DOMParser: window.DOMParser, XMLSerializer: window.XMLSerializer })
  try {
    const text = '```svg\n<svg viewBox="0 0 100 80"><script>window.example=1</script></svg>\n```'
    const document = render(text)
    assert.equal(document.querySelectorAll('script').length, 0)
    assert.match(document.querySelector('img')!.src, /^data:image\/svg\+xml/)
    assert.ok(render('```svg\n<svg>\n```').querySelector('.md-error'))
  } finally {
    Reflect.deleteProperty(globalThis, 'DOMParser')
    Reflect.deleteProperty(globalThis, 'XMLSerializer')
    window.close()
  }
})

test('表格保留列对齐，图片不能直接访问本地文件系统', () => {
  const document = render('| 猫 | 鱼 |\n| :---: | ---: |\n| 猫猫 | 3 |\n\n![图片](private.png)\n\n[链接](javascript:alert(1))')
  assert.deepEqual([...document.querySelectorAll('td')].map(node => node.style.textAlign), ['center', 'right'])
  assert.equal(document.querySelector('img, a'), null)
  assert.equal(document.querySelector('.md-image-error')?.textContent, '图片')
})

test('长截图保留完整数据，普通链接、中文路径和危险协议仍走原始规则', () => {
  const payload = 'abC+/18A'.repeat(8500) + '/A=='
  for (const mime of ['png', 'jpeg', 'gif', 'webp']) {
    const src = 'data:image/' + mime + ';base64,' + payload
    const image = parseMarkdown('![截图](' + src + ')').blocks[0].children[0].children[0].token
    assert.equal(image.type, 'image')
    assert.equal(image.attrGet('src'), src)
  }
  const mixed = parseMarkdown('![截图](data:image/png;base64,' + payload + ') https://example.org/你好')
  const link = mixed.blocks[0].children[0].children.find(n => n.token.type === 'link_open')
  assert.equal(link?.token.attrGet('href'), 'https://example.org/%E4%BD%A0%E5%A5%BD')
  const relative = parseMarkdown('![本地](图片/夏天.png)').blocks[0].children[0].children[0].token
  assert.equal(relative.attrGet('src'), encodeURI('图片/夏天.png'))
  assert.equal(render('![页面](data:text/html;base64,PA==)').querySelector('img'), null)
  assert.equal(render('[页面](javascript:alert(1))').querySelector('a'), null)
})
