import { useSyncExternalStore } from 'react'

export type Camera = { id: string; name: string }

/** Windows adds the maker's code to the name, "HP HD Webcam (04f2:b5d5)". */
export const cameraName = (label: string) => label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim()

/** Every camera, with a number on the second and later ones of the same model. */
export function nameCameras(devices: { kind: string; deviceId: string; label: string }[]): Camera[] {
  const seen: Record<string, number> = {}
  return devices.filter(d => d.kind === 'videoinput' && d.deviceId).map(d => {
    const name = cameraName(d.label) || 'Camera', n = (seen[name] = (seen[name] ?? 0) + 1)
    return { id: d.deviceId, name: n > 1 ? `${name} ${n}` : name }
  })
}

export const cameras = async () => nameCameras(await navigator.mediaDevices.enumerateDevices())

export const cameraProblem = (e: unknown) => ({
  NotAllowedError: 'Camera access is blocked',
  NotFoundError: 'Not connected',
  OverconstrainedError: 'Not connected',
  NotReadableError: 'Another app is using it',
}[(e as Error)?.name] ?? 'It didn’t start')

// The cameras found on this computer, for the list in the Library and the switcher above the slides.
type Found = { list: Camera[] | null; blocked: string; busy: boolean; none?: boolean }
const KEY = 'smat-cameras', subs = new Set<() => void>()
let found: Found = { list: null, blocked: '', busy: false }
const set = (f: Partial<Found>) => { found = { ...found, ...f }; subs.forEach(s => s()) }

// Cameras taken away one by one stay away, also after a reload, until someone presses Look again.
const OFF = 'smat-cameras-off'
const away = (): string[] => { try { return JSON.parse(localStorage.getItem(OFF) ?? '[]') } catch { return [] } }
export function dropCamera(id: string) {
  try { localStorage.setItem(OFF, JSON.stringify([...away(), id])) } catch { /* private window */ }
  const list = (found.list ?? []).filter(c => c.id !== id)
  if (list.length) set({ list }); else hideCameras()
}

export async function findCameras(all = true) {
  if (all) localStorage.removeItem(OFF)
  const md = navigator.mediaDevices
  if (!md) return set({ blocked: 'Cameras only work in the app on this computer, not over the network address.' })
  set({ busy: true })
  let why = ''
  try {
    // names stay hidden until a camera was allowed once
    if (!(await cameras()).length) (await md.getUserMedia({ video: true })).getTracks().forEach(t => t.stop())
  } catch (e) { why = (e as Error).name }
  const off = away(), list = (await cameras().catch(() => [])).filter(c => !off.includes(c.id))
  set({ list, busy: false, none: !list.length && why === 'NotFoundError', blocked: why === 'NotAllowedError' ? 'Camera access is blocked. Allow it for this page in the browser, and in Windows under Settings, Privacy, Camera.' : why === 'NotFoundError' || list.length || !why ? '' : `${cameraProblem({ name: why })}. Close other apps that use the camera, then look again.` })
  md.addEventListener('devicechange', again)
  try { localStorage.setItem(KEY, '1') } catch { /* private window */ }
}
const again = () => { findCameras(false) }
/** Switches the cameras off again, until someone looks for them. */
export function hideCameras() {
  navigator.mediaDevices?.removeEventListener('devicechange', again)
  try { localStorage.removeItem(KEY) } catch { /* private window */ }
  set({ list: null, blocked: '' })
}
/** After a reload the cameras come back by themselves, without asking anything. */
export async function restoreCameras() {
  if (!found.list && localStorage.getItem(KEY) && (await cameras().catch(() => [])).length) findCameras(false)
}
export const useFound = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => found)
