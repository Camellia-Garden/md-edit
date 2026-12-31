const { app, BrowserWindow, dialog, session } = require('electron')
const os = require('node:os')
const path = require('node:path')
const fs = require('node:fs/promises')
const { atomicWrite } = require('./files.cjs')

async function render(html, format) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'shio-print-'))
  const file = path.join(dir, 'page.html')
  let preview
  try {
    await fs.writeFile(file, html, 'utf8')
    const isolated = session.fromPartition('shio-print')
    isolated.setPermissionRequestHandler((_, __, callback) => callback(false))
    isolated.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (req, reply) => {
      reply({ cancel: req.resourceType !== 'image' || !req.url.startsWith('https:') })
    })
    preview = new BrowserWindow({ width: 1080, height: 640, useContentSize: true, show: false, frame: false,
      webPreferences: { offscreen: true, session: isolated, sandbox: true, javascript: false, contextIsolation: true,
        nodeIntegration: false, backgroundThrottling: false },
    })
    const contents = preview.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', event => event.preventDefault())
    await preview.loadFile(file)
    if (format === 'pdf') return await contents.printToPDF({ pageSize: 'A4', printBackground: true })
    // Read layout and capture the complete static page without enabling scripts.
    const capture = contents.debugger
    capture.attach()
    try {
      const { cssContentSize } = await capture.sendCommand('Page.getLayoutMetrics')
      const { height, width } = cssContentSize
      if (!Number.isFinite(height) || height > 20000 || width > 2200) throw new Error('文档尺寸过大，请改用 PDF 导出')
      const { data } = await capture.sendCommand('Page.captureScreenshot', {
        format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale: 1 },
      })
      if (!data) throw new Error('长图超出当前设备限制，请导出 PDF')
      return Buffer.from(data, 'base64')
    } finally { capture.detach() }
  } finally {
    preview?.destroy()
    await fs.unlink(file).catch(() => {})
    await fs.rmdir(dir).catch(() => {})
  }
}

async function exportFile(win, name, format, html) {
  if (!['html', 'pdf', 'png'].includes(format) || typeof html !== 'string') throw new Error('不支持的导出格式')
  const base = path.parse(path.basename(name)).name.replace(/[<>:"|?*]/g, '_') || '文档'
  const result = await dialog.showSaveDialog(win, {
    title: '导出文档', defaultPath: path.join(app.getPath('documents'), base + '.' + format),
    filters: [{ name: format.toUpperCase(), extensions: [format] }], properties: ['showOverwriteConfirmation'],
  })
  if (result.canceled || !result.filePath) return false
  if (path.extname(result.filePath).toLowerCase() !== '.' + format) throw new Error('请选择对应的文件扩展名')
  const data = format === 'html' ? html : await render(html, format)
  await atomicWrite(result.filePath, data)
  return true
}
module.exports = { exportFile }
