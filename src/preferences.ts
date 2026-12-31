import { useCallback, useEffect, useState } from 'react'

import { put, read, remove, wallKeys } from './library'

export const scenes = {
  coast: '晴日海岸', sakura: '樱雨来信', maple: '秋日书简', snow: '雪落无声', moon: '月下狐火', stars: '星海入梦',
}
export type Scene = keyof typeof scenes
export type Mode = 'edit' | 'split' | 'read'
export type Settings = {
  font: number
  zoom: number
  minimap: boolean
  opacity: number
  sidebar: boolean
  left: boolean
  sync: boolean
  interactive: boolean
  mode: Mode
  split: number
  wallpaper: Scene | 'custom' | 'none'
  collection: string
  rotation: 'fixed' | 'daily' | 'random'
  brightness: number
  blur: number
  family: 'kai' | 'song' | 'sans' | 'fang'
  leading: number
  spacing: number
  width: 'wide' | 'comfort' | 'book'
  idle: boolean
  hover: boolean
  autoSave: boolean
  resume: boolean
}

export const defaults: Settings = {
  font: 16, collection: '', rotation: 'fixed', brightness: 100, blur: 0, family: 'kai', leading: 1.9, spacing: 2.5, width: 'wide',
  idle: false, hover: true, autoSave: false, resume: true, zoom: 100, minimap: true, opacity: 76, sidebar: true, left: false, sync: true, interactive: true, mode: 'split', split: 48, wallpaper: 'coast',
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
    try {
      const previous = JSON.parse(localStorage.getItem('settings') || '{}')
      return { ...defaults, family: previous.kai === false ? 'sans' : 'kai', ...previous } as Settings
    }
    catch { return defaults }
  })
  const [gallery, setGallery] = useState<Record<string, string>>({})
  const [night, setNight] = useState(() => isNight())
  const [random] = useState(Math.random)
  function isNight() { const hour = new Date().getHours(); return hour >= 19 || hour < 7 }
  useEffect(() => {
    const timer = setInterval(() => setNight(isNight()), 60000)
    return () => clearInterval(timer)
  }, [])
  const patch = (changes: Partial<Settings>) => setPrefs(old => ({ ...old, ...changes }))
  const zoomBy = useCallback((delta: number) => setPrefs(old => {
    const zoom = delta ? Math.max(60, Math.min(250, old.zoom + delta)) : 100
    return zoom === old.zoom ? old : { ...old, zoom }
  }), [])
  useEffect(() => { localStorage.setItem('settings', JSON.stringify(prefs)) }, [prefs])
  useEffect(() => {
    const urls: Record<string, string> = {}
    let alive = true
    async function load() {
      const old = await wallpaperDB()
      if (old) {
        await put('walls', 'original', old)
        await wallpaperDB(null)
      }
      for (const key of await wallKeys()) {
        const file = await read('walls', String(key))
        if (file && alive) urls[String(key)] = URL.createObjectURL(file)
      }
      if (alive) setGallery(urls)
    }
    void load().catch(() => notify('无法读取壁纸收藏'))
    return () => { alive = false; Object.values(urls).forEach(url => URL.revokeObjectURL(url)) }
  }, [notify])
  async function choose(file: File) {
    if (!['image/png','image/jpeg','image/webp','image/avif'].includes(file.type)) return notify('请使用 PNG、JPG、WebP 或 AVIF 图片')
    try {
      (await createImageBitmap(file)).close()
      const id = crypto.randomUUID()
      await put('walls', id, file)
      const url = URL.createObjectURL(file)
      setGallery(g => ({ ...g, [id]: url }))
      patch({ wallpaper: 'custom', collection: id, rotation: 'fixed' })
    } catch { notify('无法读取或保存壁纸，请尝试其他图片') }
  }
  async function discard(id: string) {
    try {
      await remove('walls', id)
      URL.revokeObjectURL(gallery[id])
      setGallery(g => { const next = { ...g }; delete next[id]; return next })
      if (id === (prefs.collection || 'original')) patch({ wallpaper: 'coast', collection: '' })
    } catch { notify('无法移除收藏') }
  }
  const favorites = Object.keys(gallery)
  const scene = prefs.rotation === 'daily' ? (night ? 'stars' : 'coast')
    : prefs.rotation === 'random' ? (favorites.length ? 'custom' : (Object.keys(scenes) as Scene[])[Math.floor(random * 6)])
    : prefs.wallpaper
  const chosen = prefs.rotation === 'random' ? favorites[Math.floor(random * favorites.length)] : prefs.collection || 'original'
  const url = scene === 'none' ? '' : scene === 'custom' ? gallery[chosen] || './coast.png' : './' + scene + '.png'
  return { prefs, patch, url, scene, gallery, chosen, choose, discard, zoomBy }
}
