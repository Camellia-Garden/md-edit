const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')

const extensions = ['md', 'markdown', 'mdown', 'mkd', 'mkdn', 'mdtxt', 'mdwn']
const endings = { LF: '\n', CRLF: '\r\n', CR: '\r' }
const mimeTypes = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'], ['.gif', 'image/gif'], ['.avif', 'image/avif'],
  ['.bmp', 'image/bmp'], ['.svg', 'image/svg+xml'], ['.ico', 'image/x-icon'],
])

const isMarkdown = file => typeof file === 'string' && extensions.includes(path.extname(file).slice(1).toLowerCase())
const fileKey = file => process.platform === 'win32' ? file.toLowerCase() : file
const fingerprint = data => createHash('sha256').update(data).digest('hex')
const entry = file => ({ path: file, name: path.basename(file) })

function pathsFromArgs(args, cwd) {
  return args.filter(arg => !arg.startsWith('-') && isMarkdown(arg)).map(arg => path.resolve(cwd, arg))
}

function decode(data) {
  let raw
  try {
    raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
  } catch {
    throw new Error('文件不是有效的 UTF-8 文本，请转换为 UTF-8 后打开。')
  }
  if (raw.includes('\0')) throw new Error('文件含有二进制内容，无法作为 Markdown 打开。')
  const bom = raw.startsWith('\uFEFF')
  const eol = { '\r\n': 'CRLF', '\n': 'LF', '\r': 'CR' }[raw.match(/\r\n?|\n/)?.[0]] ?? 'LF'
  return { text: raw.slice(bom ? 1 : 0).replace(/\r\n?/g, '\n'), bom, eol }
}

async function currentVersion(file) {
  try {
    return fingerprint(await fs.readFile(file))
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

// Keep the last good copy until a fully written file can replace it in one rename.
async function atomicWrite(file, data, beforeRename) {
  const tmp = path.join(path.dirname(file), '.shio-' + randomUUID() + '.tmp')
  let mode = 0o600
  try {
    mode = (await fs.stat(file)).mode
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const handle = await fs.open(tmp, 'wx', mode)
  try {
    try {
      await handle.writeFile(data)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await beforeRename?.()
    await fs.rename(tmp, file)
  } catch (error) {
    await fs.unlink(tmp).catch(() => {})
    throw error
  }
}

function containedBy(root, candidate) {
  const rel = path.relative(root, candidate)
  return rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}

class Documents {
  // Only the main process can grant access by opening a file or accepting a save dialog.
  #opened = new Map()

  async open(file) {
    if (!isMarkdown(file)) throw new Error('请选择 Markdown 文件。')
    const canonical = await fs.realpath(file)
    if (!isMarkdown(canonical) || !(await fs.stat(canonical)).isFile()) throw new Error('请选择 Markdown 文件。')
    const data = await fs.readFile(canonical)
    const { text, eol, bom } = decode(data)
    const key = fileKey(canonical)
    // Reopening an existing tab must not acknowledge a change made by another editor.
    if (!this.#opened.has(key)) this.#opened.set(key, { eol, bom, version: fingerprint(data) })
    return { ...entry(canonical), text, eol, bom }
  }

  release(file) {
    this.#opened.delete(fileKey(file))
  }

  async save(source, text, destination, confirmOverwrite) {
    const prior = source !== null ? this.#opened.get(fileKey(source)) : null
    if (source !== null && !prior) throw new Error('该文档已关闭，请重新打开。')
    if (!isMarkdown(destination)) throw new Error('请使用 .md 或其他 Markdown 扩展名。')
    const file = await fs.realpath(destination).catch(error => {
      if (error.code === 'ENOENT') return destination
      throw error
    })
    if (!isMarkdown(file)) throw new Error('保存目标必须是 Markdown 文件。')
    const key = fileKey(file)
    if (source && fileKey(source) === fileKey(destination) && fileKey(source) !== key) {
      throw new Error('原文件已指向其他位置，请另存为或重新打开。')
    }
    const target = this.#opened.get(key)
    if (target && target !== prior) throw new Error('该文件已在另一个标签页中打开，请选择其他文件名。')
    const version = await currentVersion(file)
    if (target && version !== target.version && !await confirmOverwrite(file, version === null)) return null
    const { eol, bom } = prior ?? { eol: 'LF', bom: false }
    const normalized = text.replace(/\r\n?/g, '\n')
    const data = Buffer.from((bom ? '\uFEFF' : '') + normalized.replace(/\n/g, endings[eol]), 'utf8')
    await atomicWrite(file, data, async () => {
      if (await currentVersion(file) !== version) throw new Error('保存时文件再次发生变化，请重新确认后再保存。')
    })
    this.#opened.set(key, { eol, bom, version: fingerprint(data) })
    return { ...entry(file), text: normalized, eol, bom }
  }

  async image(file, src) {
    if (!this.#opened.has(fileKey(file)) || typeof src !== 'string') return null
    try {
      const relative = decodeURIComponent(src.split(/[?#]/, 1)[0])
      if (!relative || /[:\0]/.test(relative) || /^[\\/]/.test(relative)) return null
      const root = path.dirname(file)
      const local = path.resolve(root, relative)
      if (!containedBy(root, local)) return null
      // Check both the written path and the target so junctions cannot escape the document folder.
      const real = await fs.realpath(local)
      const mime = mimeTypes.get(path.extname(real).toLowerCase())
      if (!mime || !containedBy(root, real) || !(await fs.stat(real)).isFile()) return null
      const data = await fs.readFile(real)
      return 'data:' + mime + ';base64,' + data.toString('base64')
    } catch {
      return null
    }
  }
}

class Recents {
  #paths = []
  #pending = Promise.resolve()

  constructor(filename) { this.filename = filename }

  async load() {
    try {
      const items = JSON.parse(await fs.readFile(this.filename, 'utf8'))
      if (Array.isArray(items)) this.#paths = items.filter(p => isMarkdown(p) && path.isAbsolute(p)).slice(0, 15)
    } catch {
      this.#paths = []
    }
  }

  list() { return this.#paths.map(entry) }
  has(file) { return this.#paths.includes(file) }

  #persist() {
    this.#pending = this.#pending.then(() => atomicWrite(this.filename, JSON.stringify(this.#paths)))
      .catch(error => console.warn('最近文件记录未能写入。', error.code))
    return this.#pending
  }

  add(file) {
    this.#paths = [file, ...this.#paths.filter(p => fileKey(p) !== fileKey(file))].slice(0, 15)
    return this.#persist()
  }

  remove(file) {
    this.#paths = this.#paths.filter(p => p !== file)
    return this.#persist()
  }

  clear() {
    this.#paths = []
    return this.#persist()
  }
}

module.exports = { atomicWrite, Documents, Recents, extensions, pathsFromArgs, isMarkdown, containedBy }
