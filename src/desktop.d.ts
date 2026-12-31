export {}

declare global {
  interface DesktopRecent {
    path: string
    name: string
  }

  interface DesktopFile extends DesktopRecent {
    /** Source text normalized to LF. save() restores the file's line endings and BOM. */
    text: string
    eol: 'LF' | 'CRLF' | 'CR'
    bom: boolean
  }

  interface Notebook {
    path: string
    parent: string | null
    rows: (DesktopRecent & { folder: boolean })[]
  }
  interface DesktopBridge {
    exportFile(name: string, format: string, html: string): Promise<boolean>
    folder(file?: string): Promise<Notebook | null>
    folderFile(file: string): Promise<DesktopFile[]>
    open(): Promise<DesktopFile[]>
    openRecent(path: string): Promise<DesktopFile | null>
    save(path: string | null, text: string, suggestedName: string, saveAs?: boolean, automatic?: boolean): Promise<DesktopFile | null>
    recent(): Promise<DesktopRecent[]>
    clearRecent(): Promise<void>
    release(path: string): Promise<void>
    readImage(path: string, src: string): Promise<string | null>
    openExternal(url: string): Promise<void>
    defaultApps(): Promise<void>
    win(action: 'minimize' | 'maximize' | 'fullscreen' | 'close'): Promise<void>
    confirmClose(name: string): Promise<'save' | 'discard' | 'cancel'>
    setDirty(dirty: boolean): Promise<void>
    finishClose(): Promise<void>
    onFiles(callback: (files: DesktopFile[]) => void): () => void
    onMaximize(callback: (maximized: boolean) => void): () => void
    onFullscreen(callback: (fullscreen: boolean) => void): () => void
    onClose(callback: () => void): () => void
  }

  interface Window {
    desktop?: DesktopBridge
  }
}
