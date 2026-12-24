import { useSyncExternalStore } from 'react'

export type Site = 'youtube' | 'facebook'
export type Setup = Record<Site, { on: boolean; key: string }> & { quality: keyof typeof QUALITY; /** A sound input's id, '' for the computer's own choice, or 'none'. */ input: string; videoSound: boolean }
export type OnAir = { on: boolean; since?: number; level: number; sites: Partial<Record<Site, { state: 'connecting' | 'live' | 'reconnecting' | 'refused' | 'ended'; why: string; slow: boolean }>> }

export const QUALITY = {
  low: { label: '480p', width: 854, height: 480, bitrate: 1_200_000, needs: 2 },
  mid: { label: '720p', width: 1280, height: 720, bitrate: 3_000_000, needs: 5 },
  high: { label: '1080p', width: 1920, height: 1080, bitrate: 6_000_000, needs: 9 },
}

// Not under the app's usual "sc1:" name: that would put the stream keys in the backup file, which people share.
const SAVED = 'smat-stream'
export function setup(): Setup {
  const first: Setup = { youtube: { on: false, key: '' }, facebook: { on: false, key: '' }, quality: 'mid', input: '', videoSound: true }
  try { return { ...first, ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') } } catch { return first }
}
export const saveSetup = (s: Setup) => localStorage.setItem(SAVED, JSON.stringify(s))
export const onAir = (s: Setup) => (['youtube', 'facebook'] as const).filter(n => s[n].on && s[n].key.trim())

/** null: there is no local server, as in the web version. */
export const streamApi = (path = '', body?: unknown): Promise<OnAir | null> =>
  fetch('/api/stream' + path, { method: path ? 'POST' : 'GET', headers: { 'x-smat': '1' }, body: body ? JSON.stringify(body) : undefined, keepalive: path === '/stop' }).then(r => (r.ok ? r.json() : null)).catch(() => null)

let air: OnAir = { on: false, level: 0, sites: {} }
const ears = new Set<() => void>()
export const setAir = (a: OnAir) => { air = a; ears.forEach(f => f()) }
export const useAir = () => useSyncExternalStore(f => { ears.add(f); return () => ears.delete(f) }, () => air)
