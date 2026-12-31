import { useEffect, useState } from 'react'
import { ArrowUp, FileText, Folder, FolderOpen, Trash2 } from 'lucide-react'
import { IconButton, Modal } from './controls'
import type { useDocuments } from './documents'
import { keyFor, read, remove, type Snapshot } from './library'

type Docs = ReturnType<typeof useDocuments>
export function Archive({ docs, close }: { docs: Docs; close: () => void }) {
  const [history, setHistory] = useState<Snapshot[]>([])
  const [error, setError] = useState('')
  const key = keyFor(docs.current)
  useEffect(() => {
    read('history', key).then(data => setHistory(data || [])).catch(() => setError('无法读取历史'))
  }, [key])
  function item(entry: Snapshot, draft: boolean) {
    return <section key={entry.id + '-' + entry.created}>
      <b title={entry.path}>{entry.name}</b>
      <p>{entry.text.slice(0, 150) || '空文档'}</p>
      <div>{new Date(entry.created).toLocaleString()}
        <button onClick={() => { docs.restore(entry, draft); close() }}>打开副本</button>
        {draft && <IconButton icon={Trash2} label="删除草稿" onClick={() => {
          if (window.confirm('永久删除这份本地草稿？')) void docs.forget(entry.id).catch(() => setError('删除失败'))
        }}/>}
      </div>
    </section>
  }
  return <Modal title="草稿与历史" close={close}>
    <div className="library">
      <h3>待恢复草稿</h3>
      {error && <p>{error}</p>}
      {docs.recovery.length ? docs.recovery.map(r => item(r, true)) : <p>没有待恢复的草稿。意外退出后，可在这里找回最近自动备份的内容。</p>}
      <h3>当前文档的历史版本</h3>
      {history.length ? history.map(h => item(h, false)) : <p>保存已有文件时，汐笺会在本机保留修改前的版本，最多 15 份。打开副本不会覆盖原文件。</p>}
      {!!history.length && <button className="flat-link" onClick={async () => {
        if (!window.confirm('永久清空本文档的本地历史版本？')) return
        try { await remove('history', key); setHistory([]) } catch { setError('清空失败') }
      }}>清空本文档历史</button>}
    </div>
  </Modal>
}

export function FolderPanel({ root, load, open, close }: {
  root: Notebook; load: (file?: string) => void; open: (file: string) => void; close: () => void
}) {
  const [query, set] = useState('')
  return <Modal title="笔记文件夹" close={close}>
    <div className="folder-tools">
      {root.parent && <IconButton icon={ArrowUp} label="上一级" onClick={() => load(root.parent!)} />}
      <span title={root.path}>{root.path}</span>
      <button onClick={() => load()}><FolderOpen size={15}/>更换</button>
    </div>
    <input className="folder-search" placeholder="筛选当前目录…" value={query} onChange={e => set(e.target.value)} />
    <div className="recents">
      {!root.rows.length && <p>这里没有 Markdown 文件或子文件夹。</p>}
      {root.rows.filter(row => row.name.toLowerCase().includes(query.toLowerCase())).map(row =>
        <button key={row.path} onClick={() => row.folder ? load(row.path) : open(row.path)}>
          {row.folder ? <Folder size={16}/> : <FileText size={16}/>} {row.name}
        </button>)}
    </div>
  </Modal>
}
