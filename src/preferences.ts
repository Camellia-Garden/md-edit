import { useCallback, useEffect, useState } from 'react'

export type Mode = 'edit' | 'split' | 'read'
export type Settings = {
  font: number
  kai: boolean
  zoom: number
  minimap: boolean
  opacity: number
  sidebar: boolean
  left: boolean
  sync: boolean
  interactive: boolean
  mode: Mode
  split: number
  wallpaper: 'coast' | 'custom' | 'none'
}

export const defaults: Settings = {
  font: 16, kai: true, zoom: 100, minimap: true, opacity: 76, sidebar: true, left: false, sync: true, interactive: true, mode: 'split', split: 48, wallpaper: 'coast',
}

async function wallpaperDB(value?: File | null): Promise<File | undefined> {
  return new Promise((resolve, reject) => {
    const db = indexedDB.open('shiojian', 1)
    db.onupgradeneeded = () => db.result.createObjectStore('images')
    db.onerror = () => reject(db.error)
    db.onsuccess = () => {
      const tx = db.result.transaction('images', value === undefined ? 'readonly' : 'readwrite')
      const store = tx.objectStore('images')
      const req = value === undefined ? store.get('wall') : value ? store.put(value, 'wall') : store.delete('wall')
      tx.oncomplete = () => { resolve(req.result); db.result.close() }
      tx.onabort = () => { reject(tx.error); db.result.close() }
    }
  })
}

export function usePreferences(notify: (text: string) => void) {
  const [prefs, setPrefs] = useState<Settings>(() => {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem('settings') || '{}') } }
    catch { return defaults }
  })
  const [custom, setCustom] = useState<File>()
  const [url, setUrl] = useState('')
  const patch = (changes: Partial<Settings>) => setPrefs(old => ({ ...old, ...changes }))
  const zoomBy = useCallback((delta: number) => setPrefs(old => {
    const zoom = delta ? Math.max(60, Math.min(250, old.zoom + delta)) : 100
    return zoom === old.zoom ? old : { ...old, zoom }
  }), [])
  useEffect(() => { localStorage.setItem('settings', JSON.stringify(prefs)) }, [prefs])
  useEffect(() => { wallpaperDB().then(setCustom).catch(() => notify('无法读取自定义壁纸')) }, [notify])
  useEffect(() => {
    if (!custom) return
    const path = URL.createObjectURL(custom)
    setUrl(path)
    return () => URL.revokeObjectURL(path)
  }, [custom])
  async function choose(file: File | null) {
    if (file && !['image/png','image/jpeg','image/webp','image/avif'].includes(file.type)) return notify('请使用 PNG、JPG、WebP 或 AVIF 图片')
    try {
      if (file) (await createImageBitmap(file)).close()
      await wallpaperDB(file)
      setCustom(file ?? undefined)
      patch({ wallpaper: file ? 'custom' : 'coast' })
    } catch { notify('无法读取或保存壁纸，请尝试其他图片') }
  }
  return { prefs, patch, url, choose, zoomBy }
}
