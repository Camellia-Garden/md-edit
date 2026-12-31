import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import electron from 'electron'
import { _electron } from 'playwright-core'

const project = fileURLToPath(new URL('../', import.meta.url))
await access(path.join(project, 'dist/index.html')).catch(() => {
  throw new Error('找不到 dist/index.html，请先运行 npm run build。')
})
const sandbox = await mkdtemp(path.join(tmpdir(), 'shiojian-smoke-'))
const profile = path.join(sandbox, 'profile')
const first = path.join(sandbox, '海岸 日记.md')
const second = path.join(sandbox, '第二份文档.markdown')
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
delete env.VITE_DEV_SERVER_URL
const args = file => [sandbox, '--user-data-dir=' + profile, '--', file]
const invoke = promisify(execFile)

const example = [
  '# 测试日记', '', '- [ ] 核对清单', '',
  '行内公式 $x^2$', '', '$$', 'E=mc^2', '$$', '',
  '~~~html', '<button id="ordinary">仅展示源码</button>',
  '<script>window.ordinaryExecuted=true</script>', '~~~', '',
  '~~~interactive-html', '<!doctype html><button id="counter">0</button>',
  '<script>const b=document.getElementById("counter");b.onclick=()=>b.textContent++</script>', '~~~', '',
  '~~~mermaid', 'flowchart LR', '  A[Input] --> B[Output]', '~~~', '',
  '~~~svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 22 22"><circle cx="11" cy="11" r="8"/></svg>', '~~~', '',
  '正文结尾',
].join('\r\n')

async function expectSaved(check) {
  const end = Date.now() + 5000
  let data
  do {
    data = await readFile(first, 'utf8')
    if (check(data)) return
    await delay(50)
  } while (Date.now() < end)
  assert.fail('保存结果未符合预期，实际内容为 ' + JSON.stringify(data))
}

async function run(app) {
  const page = await app.firstWindow({ timeout: 15_000 })
  page.setDefaultTimeout(10_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
  const preview = page.locator('#preview .markdown-body')
  const editor = page.locator('.editor-host:not([hidden]) .cm-content')
  const heading = name => preview.getByRole('heading', { name, exact: true })
  await heading('测试日记').waitFor()
  const toolbar = page.getByRole('toolbar')
  const checkbox = preview.getByRole('checkbox', { name: /核对清单/ })
  assert.equal(await editor.isVisible(), false)
  assert.equal(await toolbar.isVisible(), false)
  assert.equal(await checkbox.isDisabled(), true)
  assert.equal(await page.locator('.sidebar').count(), 0)
  assert.ok(await page.locator('#preview').evaluate(el => el.clientHeight > innerHeight * .89 && el.clientWidth > innerWidth * .89))
  await heading('测试日记').click()
  await heading('测试日记').selectText()
  assert.equal(await page.evaluate(() => getSelection().toString()), '测试日记')
  await page.keyboard.press('Control+v')
  for (const key of ['Control+1', 'Control+2', 'Control+Shift+k', 'Control+Enter', 'a']) await page.keyboard.press(key)
  await page.keyboard.press('Control+f')
  await page.getByRole('textbox', { name: '在文中查找' }).fill('正文结尾')
  await page.getByRole('search').getByText('1 / 1').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.drawer-toggle').click()
  await page.locator('.toc button').first().click()
  assert.equal(await toolbar.isVisible(), false)
  assert.equal(await page.locator('.sidebar').count(), 0)
  assert.equal(await page.locator('.save-state').count(), 0)
  console.log('✓ 默认阅读、选字、粘贴、查找、目录和快捷键均不会切换编辑')
  assert.equal(await preview.locator('.katex').count(), 2)
  assert.equal(await preview.locator('.md-equation .katex').count(), 1)
  for (const name of ['SVG 图形', 'Mermaid 图表']) {
    const diagram = preview.getByRole('img', { name })
    await diagram.waitFor()
    await diagram.evaluate(image => image.decode())
  }
  assert.deepEqual(await preview.locator('.md-error').allTextContents(), [])
  console.log('✓ 命令行打开中文路径、KaTeX 行内与块公式、Mermaid、SVG')

  assert.match(await preview.locator('pre code').innerText(), /<button id="ordinary">仅展示源码<\/button>/)
  assert.equal(await page.locator('#ordinary').count(), 0)
  assert.equal(await page.evaluate(() => window.ordinaryExecuted), undefined)
  const frame = preview.locator('iframe')
  assert.equal(await frame.count(), 1)
  assert.equal(await frame.getAttribute('sandbox'), 'allow-scripts')
  const button = frame.contentFrame().locator('#counter')
  await button.waitFor()
  await frame.scrollIntoViewIfNeeded()
  await app.evaluate(async ({ BrowserWindow }) => {
    await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined, { stayHidden: true, stayAwake: true })
  })
  await button.click()
  assert.equal(await button.textContent(), '1')
  const isolated = await button.evaluate(() => {
    try { void parent.document; return false } catch {
      return typeof window.desktop === 'undefined' && typeof window.require === 'undefined'
    }
  })
  assert.ok(isolated, '交互脚本必须与主文档及桌面 API 隔离')
  await preview.getByRole('button', { name: '停止', exact: true }).click()
  await preview.getByText('已停止运行').waitFor()
  assert.equal(await frame.count(), 0)
  await preview.getByRole('button', { name: '运行', exact: true }).click()
  await button.waitFor()
  assert.equal(await button.textContent(), '0')
  console.log('✓ 普通 HTML 只展示源码，交互脚本可点击且与主页面隔离')

  assert.equal(await toolbar.isVisible(), false)
  await preview.getByText('正文结尾', { exact: true }).dblclick()
  await toolbar.waitFor()
  await editor.waitFor()
  await page.locator('.cursor').filter({ hasText: '第 ' + example.split('\n').length + ' 行' }).waitFor()
  await checkbox.check()
  await editor.focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('已修改')
  await preview.getByText('正文结尾已修改', { exact: true }).waitFor()
  await page.keyboard.press('Control+s')
  const expected = '\uFEFF' + example.replace('- [ ]', '- [x]') + '已修改'
  await expectSaved(data => data === expected)
  console.log('✓ 勾选任务回写、编辑与 Ctrl+S 逐字节保留 UTF-8 BOM 和 CRLF')

  const block = preview.locator('.md-block').filter({ has: page.locator('iframe') })
  await block.getByRole('button', { name: '编辑当前块' }).click()
  const dialog = page.getByRole('dialog')
  const html = '<!doctype html><button id="edited" onclick="this.textContent=42">试算</button>'
  await dialog.getByLabel('交互块高度').fill('280')
  await dialog.getByLabel('块源码').fill(html)
  const testButton = dialog.frameLocator('iframe').locator('#edited')
  await testButton.waitFor()
  // Force the hidden window to composite the replaced srcdoc before the pointer hit test.
  await app.evaluate(async ({ BrowserWindow }) => {
    await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined, { stayHidden: true, stayAwake: true })
  })
  await testButton.click()
  assert.equal(await testButton.textContent(), '42')
  await dialog.getByRole('button', { name: '应用到正文' }).click()
  await frame.contentFrame().locator('#edited').waitFor()
  assert.equal(await frame.evaluate(el => el.clientHeight), 280)
  await editor.focus()
  await page.keyboard.press('Control+s')
  await expectSaved(data => data.includes(html) && data.includes('interactive-html height=280') && !data.includes('id="counter"'))
  await page.keyboard.press('Control+,')
  const allow = dialog.getByRole('checkbox', { name: /允许交互 HTML/ })
  await allow.uncheck()
  await preview.getByText('交互 HTML 已停用').waitFor()
  assert.equal(await frame.count(), 0)
  await allow.check()
  await dialog.getByRole('button', { name: '完成' }).click()
  await frame.contentFrame().locator('#edited').waitFor()
  console.log('✓ 块面板修改、试运行和应用到正文，偏好设置可开关交互')

  await invoke(electron, args(second), { env, windowsHide: true, timeout: 10_000 })
  await heading('第二份文档').waitFor()
  assert.equal(app.windows().length, 1)
  assert.equal(await toolbar.isVisible(), false)
  await heading('第二份文档').dblclick()
  await toolbar.waitFor()
  const rows = page.locator('.doc-row')
  await rows.filter({ hasText: path.basename(second) }).waitFor()
  await editor.focus()
  await page.keyboard.press('Control+End')
  await page.getByRole('button', { name: '标题级别' }).click()
  await page.getByRole('menuitem', { name: /标题 H4/ }).click()
  await preview.getByRole('heading', { name: '末尾段落', level: 4 }).waitFor()
  await page.locator('.toc').getByRole('button', { name: '末尾段落' }).click()
  await page.keyboard.press('Control+z')
  await preview.locator('h4').waitFor({ state: 'detached' })
  await page.keyboard.press('Control+3')
  await editor.waitFor({ state: 'hidden' })
  await page.keyboard.press('Control+2')
  assert.equal(await toolbar.isVisible(), false)
  await heading('第二份文档').dblclick()
  await editor.waitFor()
  await rows.getByRole('button', { name: path.basename(first), exact: true }).click()
  await heading('测试日记').waitFor()
  assert.equal(await preview.getByRole('checkbox').isChecked(), true)
  assert.equal(await readFile(second, 'utf8'), '# 第二份文档\n\n末尾段落')
  console.log('✓ 二次启动复用窗口、H4 自动目录、撤销、切换视图与文档、无页面异常')

  const fullscreen = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())
  assert.equal(await fullscreen(), false)
  await page.keyboard.press('F11')
  await page.getByRole('button', { name: /退出全屏/ }).waitFor()
  assert.equal(await fullscreen(), true)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /进入全屏/ }).waitFor()
  await page.keyboard.press('Control+n')
  await page.keyboard.insertText(Array.from({ length: 360 }, (_, i) => '第 ' + (i + 1) + ' 行内容').join('\n'))
  await page.keyboard.press('Control+Home')
  const map = page.getByRole('scrollbar', { name: '文档缩略图' })
  await page.waitForFunction(() => document.querySelector('.map-track')?.getAttribute('aria-valuenow') === '0')
  const bounds = await map.boundingBox()
  const x = bounds.x + bounds.width / 2
  await page.mouse.click(x, bounds.y + bounds.height * .4)
  await page.waitForFunction(() => +document.querySelector('.map-track').getAttribute('aria-valuenow') > 30)
  const box = await page.locator('.map-window').boundingBox()
  await page.mouse.move(x, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, bounds.y + bounds.height * .81, { steps: 4 })
  await page.mouse.up()
  await page.waitForFunction(() => +document.querySelector('.map-track').getAttribute('aria-valuenow') > 70)
  await page.mouse.move(230, 300)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -120)
  await page.waitForFunction(() => document.querySelector('.zoom-status').textContent === '110%')
  assert.deepEqual(await page.locator('.editor-host:not([hidden]) .cm-editor, #preview')
    .evaluateAll(els => els.map(el => getComputedStyle(el).fontSize)), ['17.6px', '17.6px'])
  await page.mouse.wheel(0, 120)
  await page.keyboard.up('Control')
  await page.waitForFunction(() => document.querySelector('.zoom-status').textContent === '100%')
  await page.keyboard.press('Control+3')
  await page.locator('.result .map-track').waitFor()
  await page.locator('.result .map-track').press('End')
  await page.waitForFunction(() => document.querySelector('.map-track')?.getAttribute('aria-valuenow') === '100')
  const last = await page.evaluate(() => {
    const range = document.createRange()
    range.selectNodeContents(document.querySelector('#preview p').lastChild)
    const rect = range.getBoundingClientRect()
    return { x: rect.left + 8, y: rect.top + 8 }
  })
  await page.mouse.dblclick(last.x, last.y)
  await page.locator('.cursor').filter({ hasText: '第 360 行' }).waitFor()
  await page.getByRole('button', { name: '阅读', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('.result .map-track')?.getAttribute('aria-valuenow') === '100')
  await page.keyboard.press('Control+v')
  assert.equal(await editor.isVisible(), false)
  assert.deepEqual(errors, [])
  console.log('✓ 普通窗口启动、F11 和 Esc、Ctrl 滚轮缩放、缩略图跳转与拖动、双击定位和阅读位置恢复')
}

let app
try {
  // The bootstrap isolates all profile state before the real main process acquires its singleton lock.
  await mkdir(profile)
  await writeFile(first, '\uFEFF' + example)
  await writeFile(second, '# 第二份文档\n\n末尾段落')
  await writeFile(path.join(sandbox, 'package.json'), JSON.stringify({ name: path.basename(sandbox), main: 'launch.cjs' }))
  await writeFile(path.join(sandbox, 'launch.cjs'), [
    "const { app, dialog } = require('electron')",
    "app.setPath('userData', require('path').join(__dirname, 'profile'))",
    "app.setPath('sessionData', app.getPath('userData'))",
    "app.on('browser-window-created', (_, win) => {",
    '  win.show = win.focus = () => {}',
    '  win.webContents.setBackgroundThrottling(false)',
    '})',
    'dialog.showErrorBox = (title, detail) => console.error(title, detail)',
    'dialog.showMessageBox = async (_, options) => ({ response: options.cancelId ?? 0 })',
    'require(' + JSON.stringify(path.join(project, 'electron/main.cjs')) + ')',
  ].join('\n'))
  app = await _electron.launch({ executablePath: electron, args: args(first), env, timeout: 20_000 })
  await run(app)
} finally {
  if (app) {
    const child = app.process()
    // A failing test may leave a dirty document. Never wait on a native confirmation dialog.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(win => win.destroy())).catch(() => {})
    await app.close().catch(() => {})
    if (child.exitCode === null && child.signalCode === null) {
      const exit = once(child, 'exit')
      child.kill()
      await exit
    }
  }
  await rm(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
