// The projector's cable: what changed when a screen appeared, disappeared or came back, in words the operator can act on ("Title\nWhat to do").
import { useCallback, useEffect, useRef, useState } from 'react'

export type ScreenInfo = { label: string; isPrimary: boolean; left: number; top: number; width: number; height: number }
type ScreenDetails = { screens: ScreenInfo[]; onscreenschange: (() => void) | null }

export const NO_PROJECTOR = 'No projector found\nCheck its cable and that it’s switched on. Then press Windows + P and choose Extend.'

/** What to tell the operator: a message, '' when all is well again, undefined when nothing changed that matters. drops: when a screen was lost lately. */
export function screenProblem(before: ScreenInfo[], now: ScreenInfo[], drops: number[], at = Date.now()): string | undefined {
  const extra = (l: ScreenInfo[]) => l.filter(s => !s.isPrimary)
  const lost = extra(before).find(s => !now.some(n => n.label === s.label && !n.isPrimary)) ?? (now.length < before.length ? extra(before)[0] : undefined)
  while (drops.length && at - drops[0] > 120_000) drops.shift()
  if (lost) {
    drops.push(at)
    return drops.length > 1
      ? `Projector keeps cutting out\nThe cable to ${lost.label} looks loose or faulty. Push it in firmly at both ends, or try another one.`
      : `Projector disconnected\nCheck that ${lost.label} is on and its cable is pushed in at both ends.`
  }
  const low = extra(now).find(s => s.width < 800)
  if (low) return `Projector picture is poor\n${low.label} is only getting ${low.width} × ${low.height}. Its cable may be loose or faulty.`
  if (drops.length > 1) return // back, but it has dropped more than once: the warning stays until it's closed
  return now.length > before.length ? '' : undefined
}

/** The displays this computer has (Chrome, Edge and the desktop app), kept current as projectors are plugged in or out. */
export function useScreens() {
  const [list, setList] = useState<ScreenInfo[] | null>(null)
  const [problem, setProblem] = useState('')
  const last = useRef<ScreenInfo[]>(undefined), drops = useRef<number[]>([])
  const find = useCallback(async () => {
    try {
      const d: ScreenDetails = await (window as unknown as { getScreenDetails: () => Promise<ScreenDetails> }).getScreenDetails()
      const read = () => {
        const now = d.screens.map((x, i) => ({ label: x.label || `Screen ${i + 1}`, isPrimary: x.isPrimary, left: x.left, top: x.top, width: x.width, height: x.height }))
        const p = screenProblem(last.current ?? now, now, drops.current)
        last.current = now
        setList(now)
        if (p !== undefined) setProblem(p)
      }
      read()
      d.onscreenschange = read
    } catch { setList(null) } // permission declined
  }, [])
  // Ask straight away only if the browser won't need to show a permission prompt for it.
  useEffect(() => {
    if (!('getScreenDetails' in window)) return
    navigator.permissions?.query({ name: 'window-management' as PermissionName }).then(p => { if (p.state === 'granted') find() }, () => {})
  }, [find])
  return { list, find, problem, setProblem }
}
