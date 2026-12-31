import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import files from '../electron/files.cjs'

const { Documents, Recents, pathsFromArgs } = files

async function workspace(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'shio-files-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  return root
}

test('命令行接受带空格与中文的 Markdown 路径，忽略其他扩展名和开关', () => {
  const args = ['--foo=bar.md', '文 件.MD', 'a.mdown', 'text.html', 'b.markdown', 'c.mkd']
  assert.deepEqual(pathsFromArgs(args, process.cwd()),
    ['文 件.MD', 'a.mdown', 'b.markdown', 'c.mkd'].map(name => path.resolve(name)))
})

test('NSIS 只注册可选打开方式，扩展名与桌面打开对话框一致', async () => {
  const { build } = JSON.parse(await fs.readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(build.fileAssociations, undefined)
  assert.equal(build.win.fileAssociations, undefined)
  const nsis = await fs.readFile(new URL('../' + build.nsis.include, import.meta.url), 'utf8')
  const registered = [...nsis.matchAll(/!insertmacro \$\{ACTION\} "(\w+)"/g)].map(match => match[1])
  assert.deepEqual(registered, files.extensions)
  assert.match(nsis, /\\OpenWithProgids"/)
  assert.match(nsis, /\\RegisteredApplications"/)
  assert.doesNotMatch(nsis, /UserChoice|WriteReg\w+ .*?Software\\Classes\\\.[^\\"]*"\s+""/i)
})

test('打开、保存和另存为保留中文、BOM 和首个换行样式', async t => {
  const root = await workspace(t)
  const docs = new Documents()
  for (const [eol, newline] of Object.entries({ LF: '\n', CRLF: '\r\n', CR: '\r' })) {
    const file = path.join(root, eol + '.md')
    await fs.writeFile(file, '\uFEFF# 你好' + newline + '段落')
    const opened = await docs.open(file)
    assert.equal(opened.text, '# 你好\n段落')
    assert.equal(opened.bom, true)
    assert.equal(opened.eol, eol)
    await docs.save(opened.path, '标题\n正文\n', file, assert.fail)
    const as = path.join(root, '副本 ' + eol + '.markdown')
    const saved = await docs.save(opened.path, '\n另存', as, assert.fail)
    assert.equal(saved.name, path.basename(as))
    assert.equal(await fs.readFile(as, 'utf8'), '\uFEFF' + newline + '另存')
    assert.equal(await fs.readFile(file, 'utf8'), '\uFEFF标题' + newline + '正文' + newline)
  }
  const binary = path.join(root, 'binary.md')
  await fs.writeFile(binary, Buffer.from([0xfe, 0xff]))
  await assert.rejects(docs.open(binary), /UTF-8/)
})

test('外部更改、删除和确认期间发生的二次写入均不会静默覆盖', async t => {
  const root = await workspace(t)
  const docs = new Documents()
  const created = await docs.save(null, '初版', path.join(root, '草稿.md'), assert.fail)
  const file = created.path
  await fs.writeFile(file, '外部修改')
  await docs.open(file)
  const result = await docs.save(file, '本地修改', file, async () => false)
  assert.equal(result, null)
  assert.equal(await fs.readFile(file, 'utf8'), '外部修改')
  await assert.rejects(docs.save(file, '修改', file, async () => {
    await fs.writeFile(file, '再次更改')
    return true
  }), /再次发生变化/)
  assert.equal(await fs.readFile(file, 'utf8'), '再次更改')
  assert.deepEqual(await fs.readdir(root), ['草稿.md'])
  await docs.save(file, '确认覆盖', file, async () => true)
  await fs.unlink(file)
  assert.equal(await docs.save(file, '', file, async (_, removed) => !removed), null)
  await assert.rejects(fs.stat(file), { code: 'ENOENT' })
  await docs.save(file, '恢复', file, async (_, removed) => removed)
  assert.equal(await fs.readFile(file, 'utf8'), '恢复')
})

test('不能替换另一标签已打开的文档，已释放的路径不能直接保存', async t => {
  const root = await workspace(t)
  const docs = new Documents()
  const a = await docs.save(null, 'a', path.join(root, 'a.md'), assert.fail)
  const b = await docs.save(null, 'b', path.join(root, 'b.md'), assert.fail)
  await assert.rejects(docs.save(a.path, 'X', b.path, assert.fail), /另一个标签页/)
  docs.release(a.path)
  await assert.rejects(docs.save(a.path, 'X', a.path, assert.fail), /文档已关闭/)
  await assert.rejects(docs.save(null, 'X', path.join(root, 'a.exe'), assert.fail), /扩展名/)
  assert.equal(await fs.readFile(b.path, 'utf8'), 'b')
})

test('只允许已打开的文档读取其目录内的相对图片，阻止目录穿越和链接跳转', async t => {
  const root = await workspace(t)
  const docs = new Documents()
  const dir = path.join(root, '文档')
  const outside = path.join(root, '其他')
  await fs.mkdir(dir)
  await fs.mkdir(outside)
  await fs.writeFile(path.join(dir, '图 片.png'), 'img')
  await fs.writeFile(path.join(outside, 'image.png'), 'external')
  await fs.symlink(outside, path.join(dir, 'link'), process.platform === 'win32' ? 'junction' : 'dir')
  const { path: file } = await docs.save(null, '', path.join(dir, 'readme.md'), assert.fail)
  assert.equal(await docs.image(file, '图%20片.png?x#y'), 'data:image/png;base64,aW1n')
  for (const src of ['readme.md', 'link/image.png', '../其他/image.png', '%2E%2E/其他/image.png',
    '//host/image.png', 'https://host/image.png', path.join(dir, '图 片.png')]) {
    assert.equal(await docs.image(file, src), null)
  }
  docs.release(file)
  assert.equal(await docs.image(file, '图 片.png'), null)
})

test('最近文件去重、排序、持久化和清空', async t => {
  const root = await workspace(t)
  const file = path.join(root, 'recent-files.json')
  const list = new Recents(file)
  const a = path.join(root, 'a.md')
  const b = path.join(root, 'b.md')
  await Promise.all([list.add(a), list.add(b), list.add(a)])
  const reloaded = new Recents(file)
  await reloaded.load()
  assert.deepEqual(reloaded.list().map(row => row.name), ['a.md', 'b.md'])
  await reloaded.remove(a)
  assert.equal(reloaded.has(a), false)
  await reloaded.clear()
  await list.load()
  assert.deepEqual(list.list(), [])
})
