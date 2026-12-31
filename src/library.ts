import type { Tab } from './documents'

export const keyFor = (tab: Tab) => tab.path.toLowerCase() || (tab.demo ? 'demo' : tab.uid)
export type Snapshot = { id: string; name: string; path: string; created: number; text: string }
export type Mark = {
  id: string; at: number; quote: string; before: string; after: string
  color: 'gold' | 'rose' | 'mint' | 'sky'; note: string; starred: boolean
}
type Collections = { drafts: Snapshot; history: Snapshot[]; notes: Mark[]; walls: File }
let connection: Promise<IDBDatabase> | undefined
function database() {
  return connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('shiojian-library', 1)
    open.onupgradeneeded = () => {
      for (const name of ['drafts', 'history', 'notes', 'walls']) open.result.createObjectStore(name)
    }
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
}

async function request<T>(name: keyof Collections, mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await database()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(name, mode)
    const result = operation(tx.objectStore(name))
    tx.oncomplete = () => resolve(result.result)
    tx.onabort = () => reject(tx.error)
  })
}
export function read<K extends keyof Collections>(name: K, key: string): Promise<Collections[K] | undefined> {
  return request(name, 'readonly', store => store.get(key))
}
export function put<K extends keyof Collections>(name: K, key: string, data: Collections[K]) {
  return request(name, 'readwrite', store => store.put(data, key))
}
export const remove = (name: keyof Collections, key: string) => request(name, 'readwrite', store => store.delete(key))
export const drafts = (): Promise<Snapshot[]> => request('drafts', 'readonly', store => store.getAll())
export const wallKeys = () => request('walls', 'readonly', store => store.getAllKeys())
export function snapshot(doc: Tab, text = doc.text): Snapshot {
  return { id: doc.uid, path: doc.path, name: doc.name, created: Date.now(), text }
}
export async function remember(doc: Tab) {
  const key = keyFor(doc)
  const previous = await read('history', key) ?? []
  if (previous[0]?.text === doc.saved) return
  const list = [snapshot(doc, doc.saved), ...previous].slice(0, 15)
  let total = 0
  await put('history', key, list.filter((entry, index) => (total += entry.text.length) <= 12_000_000 || index === 0))
}
