const { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, screen, session, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const { pathToFileURL } = require('node:url')
const { Documents, Recents, extensions, pathsFromArgs, isMarkdown, containedBy } = require('./files.cjs')

const docs = new Documents()
const filters = [{ name: 'Markdown', extensions }]
const dist = path.resolve(__dirname, '../dist')
const productionURL = 'shio://app/index.html'
const dev = !app.isPackaged && process.env.VITE_DEV_SERVER_URL ? new URL(process.env.VITE_DEV_SERVER_URL) : null
if (dev && (dev.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(dev.hostname))) {
  throw new Error('开发服务器必须在本机运行。')
}
const entryURL = dev ? dev.href : productionURL
const trusted = url => url?.split('#', 1)[0] === entryURL
let win
let recent
let dirty = false
let ready = false
let pending = pathsFromArgs(process.argv.slice(1), process.cwd())

// Serve only packaged UI assets. A Markdown file is always read as data through IPC.
protocol.registerSchemesAsPrivileged([
  { scheme: 'shio', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

function secureSession() {
  protocol.handle('shio', request => {
    const url = new URL(request.url)
    const file = path.resolve(dist, '.' + decodeURIComponent(url.pathname))
    if (url.host !== 'app' || !containedBy(dist, file)) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(file).href)
  })
  const ses = session.defaultSession
  ses.on('will-download', event => event.preventDefault())
  ses.setPermissionRequestHandler((contents, type, callback, details) => {
    callback(contents === win?.webContents && type === 'clipboard-sanitized-write'
      && details.isMainFrame && trusted(details.requestingUrl))
  })
  ses.setPermissionCheckHandler((contents, type, origin) => {
    return contents === win?.webContents && type === 'clipboard-sanitized-write'
      && (origin === 'shio://app' || origin === dev?.origin)
  })
  const urls = ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*']
  ses.webRequest.onBeforeRequest({ urls }, (request, reply) => {
    const target = new URL(request.url)
    const localDev = dev && target.host === dev.host && ['http:', 'ws:'].includes(target.protocol)
    const remoteImage = target.protocol === 'https:' && request.resourceType === 'image'
    // The sandboxed srcdoc must never inherit the editor's network access.
    const inEditor = request.frame === win?.webContents.mainFrame && request.initiatorOrigin !== 'null'
    const loadingDev = localDev && request.resourceType === 'mainFrame' && trusted(request.url)
    reply({ cancel: !(loadingDev || (inEditor && (localDev || remoteImage))) })
  })
}

function showError(title, file, error) {
  const detail = { ENOENT: '找不到这个文件，可能已被移动或删除。', EACCES: '没有读写此文件的权限。',
    EPERM: '文件被占用或没有权限，请尝试另存为。', ENOSPC: '磁盘剩余空间不足。' }[error.code] || error.message
  return dialog.showMessageBox(win, {
    type: 'error', title: '汐笺', message: title, detail: [file, detail].filter(Boolean).join('\n'), buttons: ['好'],
  })
}

async function openFiles(paths) {
  const files = []
  for (const file of new Set(paths)) {
    try {
      const doc = await docs.open(file)
      await recent.add(doc.path)
      files.push(doc)
    } catch (error) {
      if (error.code === 'ENOENT') await recent.remove(file)
      await showError('无法打开文档', file, error)
    }
  }
  return files
}

async function deliver(paths) {
  if (!ready) {
    pending.push(...paths)
    return
  }
  const files = await openFiles(paths)
  if (files.length && win && !win.isDestroyed()) win.webContents.send('files', files)
}

async function confirmOverwrite(file, removed) {
  const result = await dialog.showMessageBox(win, {
    type: 'warning', title: '汐笺', defaultId: 0, cancelId: 0,
    message: removed ? '原文件已被删除，要重新创建吗？' : '文件已被其他程序修改，要覆盖这些更改吗？',
    detail: file + '\n取消后可以选择另存为，以保留两个版本。',
    buttons: ['取消', removed ? '重新创建' : '确认覆盖'],
  })
  return result.response === 1
}

async function saveFile(source, text, suggestedName, saveAs, automatic) {
  let destination = source
  try {
    if (!source || saveAs) {
      const title = path.basename(suggestedName || '未命名.md').replace(/[<>:"|?*]/g, '_')
      const name = isMarkdown(title) ? title : title + '.md'
      const result = await dialog.showSaveDialog(win, {
        title: '保存 Markdown 文件', filters,
        defaultPath: path.join(source ? path.dirname(source) : app.getPath('documents'), name),
        properties: ['showOverwriteConfirmation'],
      })
      if (result.canceled || !result.filePath) return null
      destination = result.filePath
    }
    const saved = await docs.save(source, text, destination, automatic ? async () => false : confirmOverwrite)
    if (saved) await recent.add(saved.path)
    return saved
  } catch (error) {
    await showError('无法保存文档', destination, error)
    return null
  }
}

function registerBridge() {
  function handle(channel, fn) {
    ipcMain.handle(channel, (event, ...args) => {
      if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame
          || !trusted(event.senderFrame?.url)) throw new Error('无权执行此操作。')
      return fn(...args)
    })
  }

  handle('ready', () => {
    ready = true
    void deliver(pending.splice(0))
  })
  handle('drop', paths => deliver(paths.filter(isMarkdown)))
  handle('open', async () => {
    const result = await dialog.showOpenDialog(win, {
      title: '打开 Markdown 文件', filters, properties: ['openFile', 'multiSelections'],
    })
    return result.canceled ? [] : openFiles(result.filePaths)
  })
  handle('openRecent', async file => recent.has(file) ? (await openFiles([file]))[0] ?? null : null)
  handle('exportFile', (name, format, html) => require('./export.cjs').exportFile(win, name, format, html))
  let folderRoot
  const accessible = async file => {
    const real = await fs.realpath(file)
    if (!folderRoot || (folderRoot !== real && !containedBy(folderRoot, real))) throw new Error('请重新选择文件夹')
    return real
  }
  handle('folder', async file => {
    if (file == null) {
      const choice = await dialog.showOpenDialog(win, { title: '打开笔记文件夹', properties: ['openDirectory'] })
      if (choice.canceled) return null
      folderRoot = await fs.realpath(choice.filePaths[0])
      file = folderRoot
    }
    const root = await accessible(file)
    const rows = (await fs.readdir(root, { withFileTypes: true }))
      .filter(item => !item.isSymbolicLink() && (item.isDirectory() || item.isFile() && isMarkdown(item.name)))
      .map(item => ({ name: item.name, path: path.join(root, item.name), folder: item.isDirectory() }))
      .sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name, 'zh', { numeric: true }))
    return { path: root, parent: root === folderRoot ? null : path.dirname(root), rows }
  })
  handle('folderFile', async file => openFiles([await accessible(file)]))
  handle('recent', () => recent.list())
  handle('clearRecent', () => recent.clear())
  handle('release', file => docs.release(file))
  handle('save', saveFile)
  handle('readImage', (file, src) => docs.image(file, src))
  handle('openExternal', async link => {
    const url = new URL(link)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', title: '汐笺', message: '在系统浏览器打开外部链接？', detail: url.href,
      buttons: ['取消', '打开链接'], cancelId: 0, defaultId: 0,
    })
    if (response === 1) await shell.openExternal(url.href)
  })
  handle('defaultApps', () => shell.openExternal('ms-settings:defaultapps'))
  handle('maximized', () => win.isMaximized())
  handle('fullscreen', () => win.isFullScreen())
  handle('win', action => {
    if (action === 'fullscreen') win.setFullScreen(!win.isFullScreen())
    if (action === 'minimize') win.minimize()
    if (action === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize()
    if (action === 'close') win.close()
  })
  handle('setDirty', value => { dirty = !!value })
  handle('confirmClose', async name => {
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', title: '汐笺', message: '要保存对“' + name + '”的修改吗？',
      detail: '如果不保存，本次修改将会丢失。', buttons: ['保存', '不保存', '取消'], defaultId: 0, cancelId: 2,
    })
    return ['save', 'discard', 'cancel'][response]
  })
  handle('finishClose', () => {
    dirty = false
    win.close()
  })
}

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  win = new BrowserWindow({
    title: '汐笺', icon: path.join(__dirname, '../build/icon.ico'),
    width: Math.min(width, 1440), height: Math.min(height, 920), minWidth: 930, minHeight: 610,
    frame: false, show: false, backgroundColor: '#e7f4ff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true,
      nodeIntegration: false, webSecurity: true, webviewTag: false, navigateOnDragDrop: false,
      devTools: !app.isPackaged, spellcheck: false,
    },
  })
  const contents = win.webContents
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-frame-navigate', event => {
    if (event.isMainFrame || !['about:srcdoc', 'about:blank'].includes(event.url)) event.preventDefault()
  })
  contents.on('will-attach-webview', event => event.preventDefault())
  contents.on('before-input-event', (event, input) => {
    if (input.key === 'F11') {
      event.preventDefault()
      if (input.type === 'keyDown' && !input.isAutoRepeat) win.setFullScreen(!win.isFullScreen())
    }
    if (input.key === 'F5' || ((input.control || input.meta) && input.key.toLowerCase() === 'r')) event.preventDefault()
  })
  win.on('maximize', () => contents.send('maximized', true))
  win.on('unmaximize', () => contents.send('maximized', false))
  win.on('enter-full-screen', () => contents.send('fullscreen', true))
  win.on('leave-full-screen', () => contents.send('fullscreen', false))
  win.on('close', event => {
    if (!dirty || contents.isCrashed()) return
    event.preventDefault()
    contents.send('close-requested')
  })
  win.once('ready-to-show', () => win.show())
  return win.loadURL(entryURL)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.setAppUserModelId('com.camellia.shiojian')
  app.on('second-instance', (_event, args, cwd) => {
    if (win?.isMinimized()) win.restore()
    win?.show()
    win?.focus()
    void deliver(pathsFromArgs(args, cwd))
  })
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null)
    recent = new Recents(path.join(app.getPath('userData'), 'recent-files.json'))
    await recent.load()
    secureSession()
    registerBridge()
    await createWindow()
  }).catch(error => {
    dialog.showErrorBox('汐笺启动失败', error.message)
    app.quit()
  })
}
