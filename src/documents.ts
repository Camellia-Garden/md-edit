import { useCallback, useEffect, useRef, useState } from 'react'
import sample from './sample.md?raw'
import type { Mode } from './preferences'
import { drafts, keyFor, put, read, remember, remove, snapshot, type Snapshot } from './library'

export type Tab = DesktopFile & {
  id: number
  uid: string
  saved: string
  demo?: boolean
  line: number
  col: number
  mode: Mode
}
let sequence = 0
function tab(file?: DesktopFile, demo = false): Tab {
  const id = ++sequence
  const text = demo ? sample.replace(/\r\n/g, '\n') : ''
  const doc = file ?? { path: '', name: demo ? '写给夏天的信.md' : '未命名' + (id - 1) + '.md', text, eol: 'LF', bom: false }
  return { ...doc, demo, id, uid: crypto.randomUUID(), saved: doc.text, line: 1, col: 1, mode: file || demo ? 'read' : 'split' }
}
const blank = (t: Tab) => !t.path && t.text === t.saved && (!t.text || t.demo)
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const bridge = window.desktop

export async function browserFiles(files: FileList) {
  return Promise.all(Array.from(files).filter(f => /\.(md|markdown|mdown|mkd|mkdn|mdtxt|mdwn)$/i.test(f.name)).map(async file => {
    const text = await file.text()
    return { name: file.name, path: '', text: text.replace(/\r\n?/g, '\n'), bom: false, eol: 'LF' as const }
  }))
}

function download(doc: Tab) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([doc.text], { type: 'text/markdown;charset=utf-8' }))
  link.download = doc.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}

export function useDocuments(notify: (text: string) => void, editingBlock: boolean, autoSave: boolean) {
  const [state, render] = useState(() => {
    const first = tab(undefined, true)
    return { tabs: [first], id: first.id }
  })
  const [recents, setRecents] = useState<DesktopRecent[]>([])
  const [busy, setBusy] = useState(false)
  const [recovery, setRecovery] = useState<Snapshot[]>([])
  const timers = useRef(new Map<number, number>()).current
  const autoTimers = useRef(new Map<number, number>()).current
  const auto = useRef(autoSave)
  auto.current = autoSave
  const saveLatest = useRef<(doc: Tab) => void>(() => {})
  const lock = useRef(false)
  const closing = useRef(false)
  const blockOpen = useRef(editingBlock)
  blockOpen.current = editingBlock
  const live = useRef(state)
  useEffect(() => {
    drafts().then(rows => setRecovery(rows.sort((a, b) => b.created - a.created)))
      .catch(() => notify('无法访问本地草稿库'))
  }, [notify])
  const forget = useCallback(async (uid: string) => {
    await remove('drafts', uid)
    setRecovery(rows => rows.filter(r => r.id !== uid))
  }, [])
  function restore(entry: Snapshot, draft: boolean) {
    const next = tab()
    next.text = entry.text
    next.name = (draft ? '恢复 · ' : '历史 · ') + entry.name
    if (draft) {
      next.uid = entry.id
      setRecovery(rows => rows.filter(r => r.id !== entry.id))
    } else if (entry.text) {
      void put('drafts', next.uid, snapshot(next)).catch(() => notify('无法备份恢复的版本'))
    }
    update([...live.current.tabs, next], next.id)
  }
  const current = state.tabs.find(t => t.id === state.id)!
  const refreshRecent = useCallback(async () => {
    if (bridge) setRecents(await bridge.recent())
  }, [])
  const update = useCallback((tabs: Tab[], id = live.current.id) => {
    render(live.current = { tabs, id })
  }, [])
  const change = useCallback((id: number, changes: Partial<Tab>) => {
    update(live.current.tabs.map(t => t.id === id ? { ...t, ...changes } : t))
    if (changes.text === undefined && changes.saved === undefined) return
    clearTimeout(autoTimers.get(id))
    const doc = live.current.tabs.find(t => t.id === id)
    if (!doc) return
    if (doc.text === doc.saved) {
      clearTimeout(timers.get(id))
      timers.delete(id)
      void forget(doc.uid).catch(() => notify('无法清除旧草稿'))
      return
    }
    // Throttle draft writes even during uninterrupted typing. Always take the
    // latest text, never the edit which started the timer.
    if (!timers.has(id)) timers.set(id, window.setTimeout(() => {
      timers.delete(id)
      const latest = live.current.tabs.find(t => t.id === id)
      if (latest && latest.text !== latest.saved) {
        void put('drafts', latest.uid, snapshot(latest)).catch(() => notify('本地草稿备份失败，请及时手动保存'))
      }
    }, 600))
    if (doc.path && auto.current && bridge) {
      const persist = () => {
        if (!auto.current || !live.current.tabs.some(t => t.id === id && t.text === doc.text)) return
        if (lock.current || closing.current || blockOpen.current) autoTimers.set(id, window.setTimeout(persist, 800))
        else saveLatest.current(doc)
      }
      autoTimers.set(id, window.setTimeout(persist, 3000))
    }
  }, [update, timers, autoTimers, forget, notify])
  const select = (id: number) => update(live.current.tabs, id)
  const receive = useCallback((files: DesktopFile[]) => {
    if (!files.length) return
    const before = live.current.tabs
    const tabs = !blockOpen.current && before.length === 1 && blank(before[0]) ? [] : [...before]
    let id = live.current.id
    for (const file of files) {
      const found = file.path && tabs.find(t => same(t.path, file.path))
      if (found) id = found.id
      else {
        const next = tab(file)
        tabs.push(next)
        id = next.id
      }
    }
    update(tabs, blockOpen.current ? live.current.id : id)
    void refreshRecent()
  }, [refreshRecent, update])
  const add = (demo = false) => {
    const existing = demo && state.tabs.find(t => t.demo && blank(t))
    if (existing) return select(existing.id)
    const next = tab(undefined, demo)
    update([...live.current.tabs, next], next.id)
  }
  const open = async (path?: string) => {
    if (bridge) {
      if (!path) return receive(await bridge.open())
      const file = await bridge.openRecent(path)
      if (file) receive([file])
      else void refreshRecent()
    } else {
      const input = document.createElement('input')
      input.type = 'file'
      input.multiple = true
      input.accept = '.md,.markdown,.mdown,.mkd,.mkdn,.mdtxt,.mdwn'
      input.onchange = async () => { if (input.files) receive(await browserFiles(input.files)) }
      input.click()
    }
  }
  const save = useCallback(async (doc: Tab, as = false, automatic = false) => {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    try {
      const saved = bridge ? await bridge.save(doc.path || null, doc.text, doc.name, as, automatic) : (download(doc), doc)
      if (!saved && automatic) notify('自动保存已跳过，请检查磁盘上的文件后手动保存')
      if (!saved) return false
      let backedUp = true
      try {
        if (doc.path && same(doc.path, saved.path) && doc.saved !== doc.text) await remember(doc)
        if (saved.path && !same(doc.path, saved.path)) {
          const notes = await read('notes', keyFor(doc))
          if (notes?.length) await put('notes', saved.path.toLowerCase(), notes)
        }
      } catch { backedUp = false }
      change(doc.id, { name: saved.name, path: saved.path, saved: doc.text, demo: false, eol: saved.eol, bom: saved.bom })
      if (doc.path && !same(doc.path, saved.path)) await bridge?.release(doc.path)
      void refreshRecent()
      if (!backedUp) notify('文件已保存，但本地历史或批注备份失败')
      else if (!automatic) notify(bridge ? '已保存 ' + saved.name : '已下载 ' + saved.name)
      return true
    } catch (error) {
      notify('保存失败，' + String(error))
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [change, notify, refreshRecent])
  saveLatest.current = doc => { void save(doc, false, true) }
  const close = useCallback(async (one?: Tab) => {
    if (closing.current || lock.current) return
    closing.current = true
    try {
      const targets = one ? [one] : live.current.tabs
      for (const doc of targets) {
        if (doc.text === doc.saved) continue
        const answer = bridge ? await bridge.confirmClose(doc.name)
          : window.confirm('放弃对“' + doc.name + '”的更改？') ? 'discard' : 'cancel'
        if (answer === 'cancel' || (answer === 'save' && !await save(doc))) return
        if (live.current.tabs.find(t => t.id === doc.id)?.text !== doc.text) return
      }
      for (const doc of targets) {
        clearTimeout(timers.get(doc.id))
        clearTimeout(autoTimers.get(doc.id))
        timers.delete(doc.id)
        autoTimers.delete(doc.id)
        await forget(doc.uid).catch(() => notify('无法清除旧草稿'))
        if (!doc.path && !doc.demo) await remove('notes', doc.uid).catch(() => {})
      }
      if (!one) return await bridge?.finishClose()
      const { tabs, id } = live.current
      const left = tabs.filter(t => t.id !== one.id)
      if (!left.length) left.push(tab())
      const next = left[Math.min(tabs.findIndex(t => t.id === one.id), left.length - 1)]
      const path = tabs.find(t => t.id === one.id)?.path
      update(left, id === one.id ? next.id : id)
      if (path) await bridge?.release(path)
    } finally {
      closing.current = false
    }
  }, [save, update, timers, autoTimers, forget, notify])
  const dirty = editingBlock || state.tabs.some(t => t.text !== t.saved)
  useEffect(() => {
    void bridge?.setDirty(dirty)
    if (dirty && !bridge) {
      const prevent = (e: BeforeUnloadEvent) => e.preventDefault()
      window.addEventListener('beforeunload', prevent)
      return () => window.removeEventListener('beforeunload', prevent)
    }
  }, [dirty])
  useEffect(() => {
    void refreshRecent()
    if (bridge) {
      const unsubscribe = bridge.onFiles(receive)
      const stop = bridge.onClose(() => {
        // Do not silently lose a pending block draft on Alt+F4.
        if (blockOpen.current) {
          window.alert('请先应用或取消当前块的修改，再关闭汐笺。')
          return
        }
        void close()
      })
      return () => { unsubscribe(); stop() }
    }
    const drag = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }
    const drop = async (e: DragEvent) => {
      if (!e.dataTransfer?.files.length || !Array.from(e.dataTransfer.files).some(f => /\.(md|markdown|mdown|mkd|mkdn|mdtxt|mdwn)$/i.test(f.name))) return
      drag(e)
      e.stopPropagation()
      receive(await browserFiles(e.dataTransfer.files))
    }
    window.addEventListener('dragover', drag)
    window.addEventListener('drop', drop, true)
    return () => { window.removeEventListener('dragover', drag); window.removeEventListener('drop', drop, true) }
  }, [close, receive, refreshRecent])
  return { current, tabs: state.tabs, select, change, add, open, save, close, busy, recents, recovery, restore, forget, receive,
    clearRecent: async () => { await bridge?.clearRecent(); void refreshRecent() } }
}
