import assert from 'node:assert/strict'
import { mkdtemp, writeFile, readFile, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import electron from 'electron'
import { _electron } from 'playwright-core'

const sandbox = await mkdtemp(join(tmpdir(), 'shio-features-'))
const profile = join(sandbox, 'profile')
const doc = join(sandbox, '阅读样本.md')
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
delete env.VITE_DEV_SERVER_URL
const errors = []
let app, page
const start = async () => {
  app = await _electron.launch({ executablePath: electron, args: [sandbox, '--user-data-dir=' + profile, '--', doc], env, timeout: 20000 })
  page = await app.firstWindow()
  page.setDefaultTimeout(7000)
  page.on('pageerror', error => errors.push(error.message))
  await page.getByRole('heading', { name: '海岸札记' }).waitFor()
}
const stop = async () => {
  if (!app) return
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(win => win.destroy())).catch(() => {})
  await app.close().catch(() => {})
  app = undefined
}
const button = name => page.getByRole('button', { name, exact: true })
const menu = async name => {
  await button('文件').click()
  await page.getByRole('menuitem', { name: new RegExp(name) }).click()
}
const press = key => page.keyboard.press(key)
const until = check => page.waitForFunction(check, undefined, { timeout: 6500 })
const example = ['# 海岸札记', '风吹过松林，远方是海。', '![海岸](photo.svg)', '## 第一站', '任意文字', '$x^2+1$',
  '~~~interactive\n<button>内嵌示例</button>\n~~~',
  ...Array.from({ length: 100 }, (_, i) => '第 ' + i + ' 段。' + '这里是一行文字。'.repeat(6))].join('\n\n')

try {
  await mkdir(profile)
  await writeFile(doc, example)
  await writeFile(join(sandbox, 'photo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="50"><rect width="160" height="50" fill="skyblue"/></svg>')
  await writeFile(join(sandbox, 'second.md'), '# 新的一页')
  await writeFile(join(sandbox, 'package.json'), JSON.stringify({ name: 'shio-check', main: 'test.cjs' }))
  await writeFile(join(sandbox, 'test.cjs'), [
    "const {app,dialog} = require('electron')",
    "const path = require('node:path')",
    "app.setPath('userData', path.join(__dirname, 'profile'))",
    "app.setPath('sessionData', app.getPath('userData'))",
    "app.on('browser-window-created', (_, win) => {",
    "  win.focus = () => {}",
    "  win.show = () => {win.setOpacity(0);win.setIgnoreMouseEvents(true);win.setSkipTaskbar(true);win.showInactive()}",
    "  win.webContents.setBackgroundThrottling(false)",
    "})",
    "dialog.showSaveDialog = async (_,opts) => ({filePath:path.join(__dirname,'output'+path.extname(opts.defaultPath))})",
    "dialog.showOpenDialog = async () => ({filePaths:[__dirname]})",
    "dialog.showMessageBox = async () => ({response:0})",
    'require(' + JSON.stringify(resolve('electron/main.cjs')) + ')',
  ].join('\n'))
  await start()
  await page.locator('#preview h2 .fold').click()
  assert.ok(await page.locator('#preview').getByText('任意文字', { exact: true }).isHidden())
  await page.locator('#preview h2 .fold').click()
  await page.locator('#preview img[alt=海岸]').click()
  await button('放大图片').click()
  assert.equal(await page.locator('.lightbox output').innerText(), '120%')
  await press('Escape')
  await page.locator('#preview p').first().selectText()
  await button('批注').click()
  await page.getByLabel('批注内容').fill('私人标记')
  await button('保存批注').click()
  await until(() => CSS.highlights.get('ink-gold')?.size === 1)
  await button('批注与摘录').click()
  await page.getByText('私人标记').waitFor()
  await page.locator('.passage').click()
  assert.equal(await readFile(doc, 'utf8'), example)
  console.log('✓ 章节折叠、图片放大、批注保存和跳转，原文保持不变')
  await press('Control+,')
  await button('主题与壁纸').click()
  for (const name of ['月下狐火','秋日书简','樱雨来信','雪落无声','星海入梦','晴日海岸']) {
    await button(name).click()
    await button(name).locator('img').evaluate(el => el.decode())
    assert.equal(await button(name).getAttribute('data-current'), 'true')
  }
  await button('阅读排版').click()
  await page.getByLabel('阅读宽度').selectOption('book')
  await button('完成').click()
  assert.equal(await page.locator('.app').getAttribute('data-width'), 'book')
  await menu('打开笔记文件夹')
  await button('second.md').click()
  await page.getByRole('heading', { name: '新的一页' }).waitFor()
  await press('Control+Tab')
  await page.getByRole('heading', { name: '海岸札记' }).waitFor()
  console.log('✓ 六套主题、阅读宽度、从目录打开文档、标签切换')
  for (const format of ['html','pdf','png']) {
    await menu('导出文档')
    await button(format === 'png' ? 'PNG 长图' : format.toUpperCase()).click()
    await button('选择保存位置').click()
    await page.waitForFunction(() => !document.querySelector('dialog') || document.querySelector('[role=alert]'), undefined, {timeout: 28000})
    assert.deepEqual(await page.locator('[role=alert]').allTextContents(), [])
    const content = await readFile(join(sandbox, 'output.' + format))
    if (format === 'html') {
      assert.match(content.toString(), /第 99 段/)
      assert.match(content.toString(), /内嵌示例/)
      assert.doesNotMatch(content.toString(), /私人标记|<iframe|<script/i)
    } else if (format === 'pdf') assert.equal(content.subarray(0, 4).toString(), '%PDF')
    else assert.ok(content.readUInt32BE(20) > 3000 && content.length > 60000, '长图尺寸和内容')
    console.log('✓ 导出', format, content.length)
  }
  await page.locator('#preview').evaluate(el => el.scrollTop = (el.scrollHeight - el.clientHeight) * .62)
  await wait(500)
  await press('Control+n')
  await page.keyboard.type('/')
  await page.locator('.cm-tooltip-autocomplete').waitFor()
  await page.getByRole('option').filter({hasText: '表格'}).click()
  await page.locator('#preview table').waitFor()
  await press('Control+End')
  await page.keyboard.insertText('草稿独有内容')
  await wait(1100)
  await stop()
  await start()
  await button('恢复草稿 1').waitFor()
  await until(() => CSS.highlights.get('ink-gold')?.size === 1)
  const ratio = await page.locator('#preview').evaluate(el => el.scrollTop / (el.scrollHeight - el.clientHeight))
  assert.ok(Math.abs(ratio - .62) < .04, '恢复滚动比例 ' + ratio)
  await button('恢复草稿 1').click()
  await button('打开副本').click()
  await page.locator('.editor-host:not([hidden]) .cm-content').filter({hasText:'草稿独有内容'}).waitFor()
  console.log('✓ 斜杠命令、异常退出后恢复草稿、批注和阅读位置')
  await press('Control+Tab')
  await page.locator('#preview h1').dblclick()
  await press('Control+End')
  await page.keyboard.insertText('追加段落')
  await press('Control+s')
  await page.getByText('已保存 阅读样本.md').waitFor()
  assert.equal(await readFile(doc, 'utf8'), example + '追加段落')
  await menu('草稿与历史')
  await button('打开副本').click()
  await page.locator('#preview h1').waitFor()
  assert.doesNotMatch(await page.locator('#preview').innerText(), /追加段落/)
  console.log('✓ 手动保存与历史副本')
  await press('Control+Tab')
  await press('Control+,')
  await page.getByRole('checkbox', { name: /自动保存到原文件/ }).check()
  await button('完成').click()
  const editor = page.locator('.editor-host:not([hidden]) .cm-content')
  await editor.focus()
  await press('Control+End')
  await page.keyboard.insertText('自动保存')
  await wait(3600)
  assert.equal(await readFile(doc, 'utf8'), example + '追加段落自动保存')
  await page.keyboard.insertText('本地修改')
  await writeFile(doc, '外部修改')
  await wait(3600)
  assert.equal(await readFile(doc, 'utf8'), '外部修改')
  assert.match(await editor.innerText(), /本地修改/)
  assert.deepEqual(errors, [])
  console.log('✓ 可选自动保存，外部修改冲突不会静默覆盖')
} finally {
  await stop()
  await rm(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
