import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Background, LogoPosition, Slide, Theme, Transition } from './data'

const PREFIX = 'sc1:'

/** State that survives reloads and works with no network: saved in this machine's localStorage. */
export function useSaved<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(PREFIX + key)
      return raw ? (JSON.parse(raw) as T) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value))
    } catch {
      progress.set({ label: 'Storage is full. Remove some media to keep saving.', value: 1 })
    }
  }, [key, value])
  return [value, setValue] as const
}

export const savedKeys = () => Object.keys(localStorage).filter(k => k.startsWith(PREFIX))

// ---- Progress: one global bar for downloads, imports and backups ----

type Progress = { label: string; value: number } | null // value 0–1, NaN = unknown length
let current: Progress = null
const subs = new Set<() => void>()
export const progress = {
  set(p: Progress) {
    current = p
    subs.forEach(f => f())
  },
  done() {
    setTimeout(() => progress.set(null), 400)
  },
}
export const useProgress = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => current)

export async function fetchWithProgress(url: string, onProgress: (v: number) => void) {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`)
  const total = Number(res.headers.get('content-length')) || 0
  const reader = res.body.getReader()
  const chunks: BlobPart[] = []
  let got = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    got += value.length
    onProgress(total ? got / total : NaN)
  }
  return new Blob(chunks, { type: res.headers.get('content-type') || 'application/octet-stream' })
}

// ---- Media files: IndexedDB, so videos, images and audio stay available offline ----

// tag 'background' = downloaded from the online finder; no tag = added from this computer.
export type MediaRow = { id: string; name: string; type: string; blob: Blob; tag?: 'background' | 'logo' | 'pdf'; folder?: string }
export type MediaInfo = Omit<MediaRow, 'blob'>
export const openDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('smart-church', 2)
    req.onupgradeneeded = () => {
      const names = req.result.objectStoreNames
      if (!names.contains('media')) req.result.createObjectStore('media', { keyPath: 'id' })
      if (!names.contains('kv')) req.result.createObjectStore('kv') // Bible chapters + saved translations
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  const store = (await openDb()).transaction('media', mode).objectStore('media')
  return new Promise<T>((resolve, reject) => {
    const req = run(store)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export const media = {
  put: (row: MediaRow) => tx('readwrite', s => s.put(row)),
  remove: (id: string) => tx('readwrite', s => s.delete(id)),
  all: () => tx<MediaRow[]>('readonly', s => s.getAll()),
  get: (id: string) => tx<MediaRow | undefined>('readonly', s => s.get(id)),
  patch: async (id: string, p: Partial<Omit<MediaRow, 'id' | 'blob'>>) => {
    const row = await media.get(id)
    if (row) await media.put({ ...row, ...p })
  },
}

const urls = new Map<string, string>()
/** Object URL for a stored media file, created once per window. */
export function useMediaUrl(id?: string) {
  const [url, setUrl] = useState(() => (id ? urls.get(id) : undefined))
  useEffect(() => {
    if (!id) return setUrl(undefined)
    if (urls.has(id)) return setUrl(urls.get(id))
    let live = true
    media.get(id).then(row => {
      if (!row || !live) return
      const u = URL.createObjectURL(row.blob)
      urls.set(id, u)
      setUrl(u)
    }, () => {})
    return () => {
      live = false
    }
  }, [id])
  return url
}

/** Live camera / capture card. Works offline. */
export function useCamera(deviceId?: string) {
  const [stream, setStream] = useState<MediaStream | null>(null)
  useEffect(() => {
    if (!deviceId || !navigator.mediaDevices) return
    let s: MediaStream | null = null
    let live = true
    navigator.mediaDevices
      .getUserMedia({ video: deviceId === 'default' ? true : { deviceId: { exact: deviceId }, width: 1920, height: 1080 }, audio: false })
      .then(st => (live ? setStream((s = st)) : st.getTracks().forEach(t => t.stop())), () => setStream(null))
    return () => {
      live = false
      s?.getTracks().forEach(t => t.stop())
      setStream(null)
    }
  }, [deviceId])
  return stream
}

// ---- Live state shared with Output / Stage / Lower-third / Remote windows ----

export type Mode = 'normal' | 'black' | 'clear' | 'logo'
/** A timer kept in a corner of the main screen over whatever is live. */
export type Corner = { slide: Extract<Slide, { kind: 'countdown' | 'clock' }>; startedAt: number; place: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'; size: 's' | 'm' | 'l' }

export type Live = {
  corner?: Corner | null
  /** 'stage': the projector shows live + next + clock, like the stage display. */
  projectorLook?: 'slides' | 'stage'
  slide: Slide | null
  next: Slide | null
  /** The next item's own look; the stage falls back to the live one when an older sender omits it. */
  nextTheme?: Theme
  nextBg?: Background
  theme: Theme
  bg?: Theme['bg']
  mode: Mode
  alert: string
  alertStyle: 'banner' | 'scroll'
  alertPlace?: 'top' | 'bottom'
  /** Something shown on the stage display only, instead of the main screen's picture. */
  stageSlide?: { slide: Slide; theme: Theme; bg?: Background; title: string; startedAt: number } | null
  alertSize?: 's' | 'm' | 'l'
  stageMsg: string
  title: string
  startedAt: number // when the current slide went live; drives countdowns
  serviceStart?: number
  transition: Transition
  /** from: when it would have been at 0:00, so any screen can work out where it is now; at: how far in it was (ms) when paused. */
  video: { playing: boolean; token: number; muted: boolean; from?: number; at?: number }
  /** When this background went up; every screen moves it from then. */
  bgSince?: number
  /** The presenter computer's time when the server sent this. */
  now?: number
  logoId?: string
  logoPosition?: LogoPosition
  logoSize?: number
  videoControls?: boolean
  /** Titles and backgrounds stay still, so the output and stage windows follow the presenter's setting. */
  reduceMotion?: boolean
  churchName: string
  items: { id: string; title: string }[]
  /** When this presenter last changed anything. With two presenter windows open, screens follow the newest change and ignore the other's 4-second resends. */
  changedAt?: number
}

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('smart-church-live') : null
let serverOk = true

/** Same-machine windows get it instantly via BroadcastChannel; OBS browser sources and phones via the local server. */
export function publishLive(live: Live) {
  live = { ...live, changedAt: Date.now() }
  localStorage.setItem(PREFIX + 'live', JSON.stringify(live))
  channel?.postMessage(live)
  sendToServer(live)
  // Resend now and then: a restarted server (or a phone that joins later) would otherwise see "Nothing live" until the next change.
  lastLive = live
  heartbeat ??= setInterval(() => lastLive && sendToServer(lastLive), 4000)
}

let lastLive: Live | null = null
let heartbeat: ReturnType<typeof setInterval> | undefined
function sendToServer(live: Live) {
  if (!serverOk) return
  fetch('/api/live', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(live) }).then(r => { if (!r.ok) throw r.status }).catch(() => {
    serverOk = false // static hosting / file:// — windows still sync locally
    setTimeout(() => (serverOk = true), 10_000)
  })
}

export function useLive(): Live | null {
  const [live, setLive] = useState<Live | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(PREFIX + 'live') || 'null')
    } catch {
      return null
    }
  })
  useEffect(() => { document.documentElement.dataset.motion = live?.reduceMotion ? 'reduced' : '' }, [live?.reduceMotion])
  useEffect(() => {
    const take = (next: Live) => setLive(prev => ((next.changedAt ?? 0) < (prev?.changedAt ?? 0) ? prev : next))
    const on = (e: MessageEvent<Live>) => take(e.data)
    channel?.addEventListener('message', on)
    const es = new EventSource('/api/events')
    es.addEventListener('live', e => take(onMyClock(JSON.parse((e as MessageEvent).data))))
    return () => {
      channel?.removeEventListener('message', on)
      es.close()
    }
  }, [])
  return live
}

/** Another device's clock can be minutes off: move the times it was sent onto its own clock, or its timers and videos would not match. */
export function onMyClock(l: Live, here = Date.now()): Live {
  const off = l.now ? here - l.now : 0
  if (Math.abs(off) < 1000) return l
  const add = (t?: number) => t && t + off
  return { ...l, startedAt: l.startedAt + off, serviceStart: add(l.serviceStart), bgSince: add(l.bgSince), video: { ...l.video, from: add(l.video.from) },
    corner: l.corner && { ...l.corner, startedAt: l.corner.startedAt + off }, stageSlide: l.stageSlide && { ...l.stageSlide, startedAt: l.stageSlide.startedAt + off } }
}

/** Commands from the phone remote, Stream Deck/Companion or another machine (via the local server). */
export function useRemoteCommands(run: (cmd: { cmd: string; itemId?: string }) => void) {
  useEffect(() => {
    const es = new EventSource('/api/events')
    es.addEventListener('cmd', e => run(JSON.parse((e as MessageEvent).data)))
    return () => es.close()
  }, [run])
}

export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    addEventListener('online', up)
    addEventListener('offline', down)
    return () => {
      removeEventListener('online', up)
      removeEventListener('offline', down)
    }
  }, [])
  return online
}

/** Re-render every second (clocks, countdowns, on-air timer). */
export function useNow(active = true, every = 1000) {
  const [, setNow] = useState(0)
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => setNow(Date.now()), every)
    return () => clearInterval(t)
  }, [active, every])
  return Date.now() // fresh on every render: a stored time was up to a second old, or from before a countdown even began
}

export const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')
  return `${h ? h + ':' : ''}${mm}:${String(s % 60).padStart(2, '0')}`
}

/** How much to darken a photo so white lyrics stay readable: bright photos get more. */
export async function autoDimFor(blob: Blob) {
  try {
    const bmp = await createImageBitmap(blob, { resizeWidth: 32, resizeHeight: 18 })
    const c = new OffscreenCanvas(32, 18)
    const ctx = c.getContext('2d')!
    ctx.drawImage(bmp, 0, 0)
    const d = ctx.getImageData(0, 0, 32, 18).data
    let sum = 0
    for (let i = 0; i < d.length; i += 4) sum += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255
    const lum = sum / (d.length / 4)
    return lum > 0.65 ? 0.6 : lum > 0.45 ? 0.45 : lum > 0.3 ? 0.3 : 0.15
  } catch {
    return 0.35 // video or unreadable: a safe middle
  }
}

export const blobToDataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(b)
  })

export function download(name: string, data: BlobPart, type = 'application/json') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/**
 * Only one presenter window may drive the screens; a second one would overwrite the output with its own state.
 * Uses a Web Lock held for the window's lifetime. Returns [isPresenter, takeOver].
 */
export function usePresenter(): [boolean, () => void] {
  const [presenter, setPresenter] = useState(true)
  const stealRef = useRef<() => void>(() => {})
  useEffect(() => {
    if (!navigator.locks) return // old browsers: behave as before
    const LOCK = 'smart-church-presenter'
    let dead = false
    let release = () => {}
    // Callbacks can run after unmount (StrictMode double-mount); never hold the lock for a dead effect.
    const hold = () => { if (dead) return Promise.resolve(); setPresenter(true); return new Promise<void>(r => (release = r)) }
    const lost = () => { if (!dead) { setPresenter(false); wait() } }
    const wait = () => { navigator.locks.request(LOCK, hold).catch(lost) } // queues until the other window closes
    navigator.locks.request(LOCK, { ifAvailable: true }, lock => (lock ? hold() : (lost(), undefined))).catch(lost)
    stealRef.current = () => { navigator.locks.request(LOCK, { steal: true }, hold).catch(lost) }
    return () => { dead = true; release() }
  }, [])
  return [presenter, () => stealRef.current()]
}
