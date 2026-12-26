import { cameraName, cameraProblem, cameras } from './camera'
import { isPhone, onPhones, phoneStream, takePhone } from './phones'
import { setAir } from './stream'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Background, Look, LogoPosition, Second, Slide, Strip, Theme, Transition } from './data'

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
/** Another computer on the Wi-Fi: the files are not here, so they come from the presenter's. */
const away = !['localhost', '127.0.0.1'].includes(location.hostname) && location.protocol === 'http:'
/** Object URL for a stored media file, created once per window. */
export function useMediaUrl(id?: string) {
  const [url, setUrl] = useState(() => (id ? urls.get(id) : undefined))
  useEffect(() => {
    if (!id) return setUrl(undefined)
    if (urls.has(id)) return setUrl(urls.get(id))
    let live = true
    media.get(id).then(row => {
      if (!live) return
      if (!row) return away ? setUrl(`/api/media?id=${encodeURIComponent(id)}`) : undefined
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

// A camera already running in the presenter's window is shared with every other place that shows it, so switching to it is instant, on the projector too.
type Lender = Window & { scCams?: { id: string; s: MediaStream }[] }
const lender = (): Lender => { try { return (opener as Lender | null)?.scCams ? opener as Lender : window } catch { return window } }
if (!new URLSearchParams(location.search).has('view')) (window as Lender).scCams = []
const running = (id: string) => lender().scCams?.find(c => c.id === id && c.s.getVideoTracks()[0]?.readyState === 'live')?.s.clone()

/** Live camera / capture card. Works offline. Comes back by itself after it was unplugged or used by another app. */
export function useCamera(deviceId?: string, name = '') {
  const [state, setState] = useState<{ stream: MediaStream | null; problem?: string }>({ stream: null })
  useEffect(() => {
    if (deviceId && isPhone(deviceId)) {
      const take = () => { const stream = phoneStream(deviceId); setState({ stream, problem: stream ? undefined : 'Not connected' }) }
      take()
      return onPhones(take)
    }
    const md = navigator.mediaDevices
    if (!deviceId || !md) return
    let s: MediaStream | null = null, live = true, busy = false, had = false, retry = 0
    const cams = (window as Lender).scCams
    const open = async () => {
      if (!live || busy || s) return
      busy = true
      clearTimeout(retry)
      try {
        // In another USB port a camera gets a new id: find it by name. Not once it has run, or a second one of the same model would take its place.
        const warm = running(deviceId)
        const all = had || warm ? [] : await cameras(), moved = all.some(c => c.id === deviceId) ? undefined : all.find(c => c.name === cameraName(name))
        const got = warm ?? await md.getUserMedia({ video: deviceId === 'default' ? true : { deviceId: { exact: moved?.id ?? deviceId }, width: 1920, height: 1080, frameRate: 30 }, audio: false })
        if (!live) return got.getTracks().forEach(t => t.stop())
        s = got
        had = true
        s.getVideoTracks()[0].onended = () => { s = null; setState({ stream: null, problem: 'Not connected' }); open() }
        cams?.push({ id: deviceId, s })
        setState({ stream: s })
      } catch (e) {
        if (!live) return
        setState({ stream: null, problem: cameraProblem(e) })
        if ((e as Error).name !== 'NotAllowedError') retry = window.setTimeout(open, 3000)
      } finally { busy = false }
    }
    open()
    md.addEventListener('devicechange', open)
    return () => {
      live = false
      clearTimeout(retry)
      md.removeEventListener('devicechange', open)
      s?.getTracks().forEach(t => t.stop())
      cams?.splice(0, cams.length, ...cams.filter(c => c.s !== s))
      setState({ stream: null })
    }
  }, [deviceId, name])
  return state
}

// ---- Live state shared with Output / Stage / Lower-third / Remote windows ----

export type Mode = 'normal' | 'black' | 'clear' | 'logo'
/** A timer kept in a corner of the main screen over whatever is live. */
export type Corner = { slide: Extract<Slide, { kind: 'countdown' | 'clock' }>; startedAt: number; place: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'; size: 's' | 'm' | 'l' }

/** The video a camera or another slide took over from, and where it was (ms). It waits there, paused, and goes on from there. */
export type Held = { url?: string; mediaId?: string; at: number }

export type Live = {
  corner?: Corner | null
  /** 'stage': the projector shows live + next + clock, like the stage display. */
  projectorLook?: 'slides' | 'stage'
  slide: Slide | null
  /** The camera or video the words in `slide` are shown over, and which part of long words is up. */
  under?: Slide
  part?: number
  strip?: Strip
  second?: Second | null
  looks?: Record<string, Look>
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
  video: { playing: boolean; token: number; muted: boolean; subtitles?: boolean; from?: number; at?: number; /** The place dragged to on the time bar; n counts the drags. */ seek?: { to: number; n: number } }
  /** When this background went up; every screen moves it from then. */
  bgSince?: number
  /** The presenter computer's time when the server sent this. */
  now?: number
  logoId?: string
  logoPosition?: LogoPosition
  logoSize?: number
  videoControls?: boolean
  /** Link of the video waiting in Preview, so the projector can load it before it goes live. */
  ahead?: string
  held?: Held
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
  try { localStorage.setItem(PREFIX + 'live', JSON.stringify(live)) } catch { /* storage is full: the screens still get it below, and useSaved tells the operator */ }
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

/** Browsers refuse sound in a window nobody has clicked, such as a projector that was just reloaded. The desktop app allows it. */
const mayPlay = () => navigator.userAgent.includes('Electron') || (navigator.userActivation?.hasBeenActive ?? false)
/** Chrome also allows sound straight away on a site that is often used for it. A silent audio context starts running only then. */
const soundAllowed = (): Promise<boolean> => new Promise(done => {
  try {
    const a = new AudioContext(), end = () => { const ok = a.state === 'running'; void a.close(); done(ok) }
    if (a.state === 'running') end(); else setTimeout(end, 400)
  } catch { done(false) }
})
const speaker = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('smart-church-sound') : null
/** Facebook's player forbids sound in a browser until the video itself is clicked (the Windows app is let off). A click on it in Preview counts for the Live panel's copy too, so that window carries its sound, not the projector. */
const fbClicked = new Set<string>()
export const isFacebook = (url?: string) => /^https:\/\/([\w-]+\.)?(facebook\.com|fb\.watch)\//.test(url ?? '')
const fbQuiet = (url?: string) => isFacebook(url) && !navigator.userAgent.includes('Electron') && !fbClicked.has(url!)
export function setFbClicked(url: string, yes: boolean) { if (yes) fbClicked.add(url); else fbClicked.delete(url); dispatchEvent(new Event('sc-fb')) }
export const useNeedsClick = (url?: string) => useSyncExternalStore(on => { addEventListener('sc-fb', on); return () => removeEventListener('sc-fb', on) }, () => fbQuiet(url))
/** Which videos have subtitles, as their site says. YouTube's player tells; for Facebook the local server looks. */
const withSubtitles = new Map<string, boolean>()
export function setSubtitles(url: string, has: boolean) { if (withSubtitles.get(url) !== has) { withSubtitles.set(url, has); dispatchEvent(new Event('sc-withSubtitles')) } }
export function useSubtitles(url?: string) {
  useEffect(() => {
    if (url && isFacebook(url) && !withSubtitles.has(url)) fetch('/api/link?url=' + encodeURIComponent(url)).then(r => r.json()).then(d => setSubtitles(url, d.subtitles !== false), () => setSubtitles(url, true)) // can't tell: offer them
  }, [url])
  return useSyncExternalStore(on => { addEventListener('sc-withSubtitles', on); return () => removeEventListener('sc-withSubtitles', on) }, () => (url ? withSubtitles.get(url) : undefined))
}
export function useMayPlay() {
  const [ok, setOk] = useState(mayPlay), asked = useRef(false)
  useEffect(() => { // a player inside this window was refused sound after all: let the other window carry it until someone clicks here
    const no = () => setOk(false)
    addEventListener('sc-refused', no)
    return () => removeEventListener('sc-refused', no)
  }, [])
  useEffect(() => {
    if (ok) return
    const on = () => mayPlay() && setOk(true)
    if (!asked.current) { asked.current = true; void soundAllowed().then(yes => yes && setOk(true)) }
    for (const e of ['pointerup', 'keydown', 'click']) addEventListener(e, on)
    return () => { for (const e of ['pointerup', 'keydown', 'click']) removeEventListener(e, on) }
  }, [ok])
  return ok
}
/** The projector says it can carry the sound, for as long as it is open. Returns whether it can. */
export function useSpeaker(on: boolean) {
  const ok = useMayPlay()
  useEffect(() => {
    if (!on || !ok) return
    const say = () => speaker?.postMessage(1)
    say()
    const t = setInterval(say, 1000)
    return () => { clearInterval(t); speaker?.postMessage(0) }
  }, [on, ok])
  return ok
}
/** Is a projector window on this computer carrying the sound? If not, the Live panel plays it, so the room never goes silent. shortcut: a projector opened on another computer isn't heard here, so both play; use Mute there if that matters. */
export function useProjectorSound() {
  const [heard, setHeard] = useState(true) // wait to hear from it before playing here too
  useEffect(() => {
    let t = setTimeout(setHeard, 2500, false)
    const on = (e: MessageEvent) => { clearTimeout(t); setHeard(!!e.data); if (e.data) t = setTimeout(setHeard, 5000, false) } // longer than a hidden window's slowed timers
    speaker?.addEventListener('message', on)
    return () => { clearTimeout(t); speaker?.removeEventListener('message', on) }
  }, [])
  return heard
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
    corner: l.corner && { ...l.corner, startedAt: l.corner.startedAt + off }, stageSlide: l.stageSlide && { ...l.stageSlide, startedAt: l.stageSlide.startedAt + off }, second: l.second && { ...l.second, startedAt: l.second.startedAt + off } }
}

/** Commands from the phone remote, Stream Deck/Companion or another machine (via the local server). */
export function useRemoteCommands(run: (cmd: { cmd: string; itemId?: string }) => void) {
  useEffect(() => {
    const es = new EventSource('/api/events')
    es.addEventListener('cmd', e => run(JSON.parse((e as MessageEvent).data)))
    es.addEventListener('phone', e => takePhone(JSON.parse((e as MessageEvent).data)))
    es.addEventListener('want', async e => { const { id } = JSON.parse((e as MessageEvent).data), row = await media.get(id); if (row) void fetch(`/api/media?id=${encodeURIComponent(id)}`, { method: 'POST', headers: { 'content-type': row.type || row.blob.type, 'x-smat': '1' }, body: row.blob }).catch(() => {}) })
    es.addEventListener('stream', e => setAir(JSON.parse((e as MessageEvent).data)))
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
