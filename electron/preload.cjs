const { contextBridge, ipcRenderer, webUtils } = require('electron')

if (process.isMainFrame) {
  // Expose individual operations only. In particular, never pass IPC event objects to page code.
  const call = channel => (...args) => ipcRenderer.invoke(channel, ...args)
  function subscribe(channel, callback) {
    const listener = (_event, ...args) => callback(...args)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
  contextBridge.exposeInMainWorld('desktop', {
    open: call('open'),
    exportFile: call('exportFile'),
    folder: call('folder'),
    folderFile: call('folderFile'),
    openRecent: call('openRecent'),
    save: call('save'),
    recent: call('recent'),
    clearRecent: call('clearRecent'),
    release: call('release'),
    readImage: call('readImage'),
    openExternal: call('openExternal'),
    defaultApps: call('defaultApps'),
    win: call('win'),
    setDirty: call('setDirty'),
    confirmClose: call('confirmClose'),
    finishClose: call('finishClose'),
    onFiles(callback) {
      const unsubscribe = subscribe('files', callback)
      void ipcRenderer.invoke('ready')
      return unsubscribe
    },
    onMaximize(callback) {
      const unsubscribe = subscribe('maximized', callback)
      void ipcRenderer.invoke('maximized').then(callback)
      return unsubscribe
    },
    onFullscreen(callback) {
      const unsubscribe = subscribe('fullscreen', callback)
      void ipcRenderer.invoke('fullscreen').then(callback)
      return unsubscribe
    },
    onClose: callback => subscribe('close-requested', callback),
  })

  window.addEventListener('dragover', event => {
    if (!event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }, true)
  window.addEventListener('drop', event => {
    if (!event.isTrusted || !event.dataTransfer?.files.length) return
    const paths = Array.from(event.dataTransfer.files, file => webUtils.getPathForFile(file))
      .filter(file => /\.(md|markdown|mdown|mkd|mkdn|mdtxt|mdwn)$/i.test(file))
    if (!paths.length) return
    event.preventDefault()
    event.stopImmediatePropagation()
    void ipcRenderer.invoke('drop', paths)
  }, true)
}
