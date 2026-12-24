import { useEffect, useState } from 'react'

// A browser may keep the page itself for ten minutes, and an open tab for days. The page names its script by its contents, so another name means a newer version.
const NAME = /assets\/index-[\w-]+\.js/
const mine = () => document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src.match(NAME)?.[0]

/** The script name of a newer version, if there is one. Quiet when offline. */
async function newer() {
  const now = mine()
  if (!now || !/^https?:/.test(location.protocol) || navigator.userAgent.includes('Electron')) return // the Windows app updates itself
  const page = await fetch(`${location.pathname}?fresh=${Date.now()}`, { cache: 'no-store' }).then(r => (r.ok ? r.text() : ''), () => '')
  const there = page.match(NAME)?.[0]
  return there && there !== now ? there : undefined
}

function load(name: string) {
  const u = new URL(location.href)
  u.searchParams.set('fresh', name.slice(13, -3)) // an address no cache has seen
  location.replace(u)
}

/** Just opened with an old copy: get the new one straight away, once. */
export async function openLatest() {
  const u = new URL(location.href), tried = u.searchParams.get('fresh')
  if (tried) { u.searchParams.delete('fresh'); history.replaceState(null, '', u) }
  const name = tried ? undefined : await newer()
  if (name) load(name)
}

/** While the app stays open: is there a newer version? It never reloads by itself, a service may be on. */
export function useNewer() {
  const [name, setName] = useState<string>()
  useEffect(() => {
    const look = () => { if (!document.hidden) void newer().then(n => n && setName(n)) }
    const t = setInterval(look, 5 * 60_000)
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look) }
  }, [])
  return name && (() => load(name))
}
