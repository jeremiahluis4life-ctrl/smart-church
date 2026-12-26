import { useSyncExternalStore } from 'react'

export type Site = 'youtube' | 'facebook'
export type Setup = Record<Site, { on: boolean; key: string }> & { quality: keyof typeof QUALITY; /** A sound input's id, '' for the computer's own choice, or 'none'. */ input: string; videoSound: boolean; /** Loudness in percent. */ volume: number; videoVolume: number; muted: boolean; /** Holds the church sound back to meet the cameras, in milliseconds. */ delay: number; /** The same sound in both ears, for a mixer cable that carries only one side. */ mono: boolean }
export type OnAir = { on: boolean; since?: number; level: number; sites: Partial<Record<Site, { state: 'connecting' | 'live' | 'reconnecting' | 'refused' | 'ended'; why: string; slow: boolean }>> }

export const QUALITY = {
  low: { label: '480p', width: 854, height: 480, bitrate: 1_200_000, needs: 2 },
  mid: { label: '720p', width: 1280, height: 720, bitrate: 3_000_000, needs: 5 },
  high: { label: '1080p', width: 1920, height: 1080, bitrate: 6_000_000, needs: 9 },
}

// Not under the app's usual "sc1:" name: that would put the stream keys in the backup file, which people share.
export const SAVED = 'smat-stream'
export function setup(): Setup {
  const first: Setup = { youtube: { on: false, key: '' }, facebook: { on: false, key: '' }, quality: 'mid', input: '', videoSound: true, volume: 100, videoVolume: 100, muted: false, delay: 0, mono: false }
  try { return { ...first, ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') } } catch { return first }
}
export const saveSetup = (s: Setup) => localStorage.setItem(SAVED, JSON.stringify(s))
export const onAir = (s: Setup) => (['youtube', 'facebook'] as const).filter(n => s[n].on && s[n].key.trim())

/** The website has no local server, so its stream goes through a small helper online (relay/worker.mjs). The stream window's worker holds the line to it; the windows talk to that worker over this channel. */
const RELAY: string = import.meta.env.VITE_STREAM_URL ?? 'https://smart-church-stream.jeremiahluis4life.workers.dev/'
export const relayLine = (id: string) => `${RELAY.replace(/^http/, 'ws')}?id=${id}`
export type Order = { do: 'add'; name: Site; key: string } | { do: 'stop' }
const line = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('smat-stream')

let way: Promise<'local' | 'web' | null> | undefined
/** How this window can stream: through the local server, the helper online, or not at all. Asked again after a no. */
export const streamWay = () => way ??= local().then(a => a ? 'local' as const : !('MediaStreamTrackProcessor' in window) ? null : fetch(RELAY, { signal: AbortSignal.timeout(8000) }).then(r => (r.ok ? 'web' as const : null), () => null)).then(w => { if (!w) way = undefined; return w })

/** null: it did not work, or there is no way to stream. */
export const streamApi = async (path = '', body?: Record<string, unknown>): Promise<OnAir | null> => {
  if (await streamWay() !== 'web') return local(path, body)
  if (path) line?.postMessage({ do: path.slice(1), ...body })
  return air
}
const local = (path = '', body?: unknown): Promise<OnAir | null> =>
  fetch('/api/stream' + path, { method: path ? 'POST' : 'GET', headers: { 'x-smat': '1' }, body: body ? JSON.stringify(body) : undefined, keepalive: path === '/stop' }).then(r => (r.ok ? r.json() : null)).catch(() => null)

let air: OnAir = { on: false, level: 0, sites: {} }
const ears = new Set<() => void>()
export const setAir = (a: OnAir) => { air = a; ears.forEach(f => f()) }
let last = 0
if (line && !new URLSearchParams(location.search).has('view')) {
  line.onmessage = ({ data }) => { if (data.sites) { last = Date.now(); setAir(data) } }
  setInterval(() => { if (last && Date.now() - last > 7000) { last = 0; if (air.on) setAir({ ...air, on: false }) } }, 1000) // the stream window is gone
}
export const useAir = () => useSyncExternalStore(f => { ears.add(f); return () => ears.delete(f) }, () => air)
