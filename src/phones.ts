// Phones as cameras. A phone sends its offer through the local server (api.mjs); the picture then comes straight from the phone. Only the presenter's window is connected; the projector windows it opened take the picture from it.
export type Phone = { id: string; name: string; on: boolean; stream: MediaStream; pc: RTCPeerConnection }
type Home = Window & { scPhones?: Map<string, Phone> }

const mine = new Map<string, Phone>()
if (!new URLSearchParams(location.search).has('view')) (window as Home).scPhones = mine
const home = (): Home => { try { return (opener as Home | null)?.scPhones ? opener as Home : window } catch { return window } }

/** This window's name for the phones' code, so another open SMΛT Church window doesn't take the phone. It stays the same over a reload. */
export const windowId = () => { const id = sessionStorage.getItem('sc-window') ?? crypto.randomUUID().slice(0, 8); sessionStorage.setItem('sc-window', id); return id }

export const isPhone = (id?: string) => !!id?.startsWith('phone:')
export const phones = () => [...(home().scPhones?.values() ?? [])].filter(p => p.on).map(p => ({ id: 'phone:' + p.id, name: p.name }))
export const phoneStream = (id: string) => { const p = home().scPhones?.get(id.slice(6)); return p?.on ? p.stream : null }
export function onPhones(f: () => void) { const h = home(); h.addEventListener('sc-phones', f); return () => h.removeEventListener('sc-phones', f) }

/** Lets go of one phone. */
export function dropPhone(id: string) {
  const p = mine.get(id.slice(6))
  p?.pc.close()
  mine.delete(id.slice(6))
  dispatchEvent(new Event('sc-phones'))
}

/** Browsers hide this computer's address behind a made-up name that phones can't always look up: put the real ones back. */
export function withAddresses(sdp: string, ips: string[]) {
  return sdp.split('\r\n').flatMap(l => (/^a=candidate:.* [\w-]+\.local /.test(l) ? [...ips.map(ip => l.replace(/ [\w-]+\.local /, ` ${ip} `)), l] : [l])).join('\r\n')
}

export async function takePhone(o: { n: number; w: string; id: string; name: string; sdp: string }) {
  if (o.w !== windowId()) return
  const say = () => dispatchEvent(new Event('sc-phones')), pc = new RTCPeerConnection(), old = mine.get(o.id)
  const taken = [...mine.values()].filter(p => p.id !== o.id).map(p => p.name)
  let name = old?.name ?? o.name
  for (let i = 2; taken.includes(name); i++) name = `${o.name} ${i}`
  const p: Phone = { id: o.id, name, on: false, stream: new MediaStream(), pc }
  pc.ontrack = e => { p.stream = e.streams[0] ?? new MediaStream([e.track]) }
  pc.ondatachannel = e => { e.channel.onclose = () => { pc.close(); p.on = false; say() } } // the phone's page was closed
  pc.onconnectionstatechange = () => {
    if (mine.get(o.id) !== p) return
    p.on = pc.connectionState === 'connected' || (p.on && pc.connectionState === 'disconnected') // a short gap in the Wi-Fi mends itself
    if (pc.connectionState === 'failed') pc.close()
    say()
  }
  mine.set(o.id, p)
  old?.pc.close()
  say()
  try {
    await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp })
    await pc.setLocalDescription(await pc.createAnswer())
    await Promise.race([new Promise<void>(r => { pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r() }; if (pc.iceGatheringState === 'complete') r() }), new Promise(r => setTimeout(r, 1500))])
    const { nets } = await fetch('/api/info').then(r => r.json()) as { nets: { ip: string }[] }
    await fetch('/api/phone/answer', { method: 'POST', body: JSON.stringify({ n: o.n, sdp: withAddresses(pc.localDescription!.sdp, nets.map(x => x.ip)) }) })
  } catch { pc.close(); mine.delete(o.id); say() }
}
