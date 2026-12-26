// Phones as cameras. A phone sends its offer through the local server (api.mjs); the picture then comes straight from the phone. Only the presenter's window is connected; the projector windows it opened take the picture from it.
export type Phone = { id: string; name: string; on: boolean; stream: MediaStream; pc: RTCPeerConnection; talk?: RTCDataChannel }
type Home = Window & { scPhones?: Map<string, Phone> }

const mine = new Map<string, Phone>()
if (!new URLSearchParams(location.search).has('view')) {
  (window as Home).scPhones = mine
  addEventListener('pagehide', () => mine.forEach(p => p.pc.close())) // a reload: the phone hears it at once and joins again
}
const home = (): Home => { try { return (opener as Home | null)?.scPhones ? opener as Home : window } catch { return window } }

/** This window's name for the phones' code, so another open SMΛT Church window doesn't take the phone. It stays the same over a reload. */
export const windowId = () => { const id = sessionStorage.getItem('sc-window') ?? crypto.randomUUID().slice(0, 8); sessionStorage.setItem('sc-window', id); return id }

export const isPhone = (id?: string) => !!id?.startsWith('phone:')
export const phones = () => [...(home().scPhones?.values() ?? [])].filter(p => p.on).map(p => ({ id: 'phone:' + p.id, name: p.name }))
export const phoneStream = (id: string) => { const p = home().scPhones?.get(id.slice(6)); return p?.on ? p.stream : null }
export function onPhones(f: () => void) { const h = home(); h.addEventListener('sc-phones', f); return () => h.removeEventListener('sc-phones', f) }

// Phones that were deleted and don't know it yet. Each is told to stop joining by itself; once it has answered, it may come back with a tap on Connect.
const gone = new Set<string>()
function goodbye(id: string, pc: RTCPeerConnection, talk?: RTCDataChannel) {
  setTimeout(() => pc.close(), 2000) // no answer: an older phone page, or no Wi-Fi right now
  if (!talk) return
  talk.onmessage = () => { gone.delete(id); pc.close() }
  const say = () => talk.send('bye')
  if (talk.readyState === 'open') say(); else talk.onopen = say
}
/** Deletes one phone. It stays away until someone taps Connect on it. */
export function dropPhone(id: string) {
  const key = id.slice(6), p = mine.get(key)
  if (!p) return
  gone.add(key)
  mine.delete(key)
  goodbye(key, p.pc, p.talk)
  dispatchEvent(new Event('sc-phones'))
}

/** Browsers hide this computer's address behind a made-up name that phones can't always look up: put the real ones back. */
export function withAddresses(sdp: string, ips: string[]) {
  return sdp.split('\r\n').flatMap(l => (/^a=candidate:.* [\w-]+\.local /.test(l) ? [...ips.map(ip => l.replace(/ [\w-]+\.local /, ` ${ip} `)), l] : [l])).join('\r\n')
}

// Over the internet, with no server of ours to introduce the phone (and no extra window on the phone), the two swap one note each through PeerJS, a free public service made for this.
// Each note is signed with a key that is only in the code on the screen, after the #, so nobody without the code can join. The picture itself goes straight from phone to computer.
// shortcut: a free public service without a promise, move to our own server once there is one. public/phone.html has the other half.
const STUN = [{ urls: 'stun:stun.l.google.com:19302' }]
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('')
const signer = (k: string) => crypto.subtle.importKey('raw', new TextEncoder().encode(k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
const sign = async (k: string, ...parts: string[]) => hex(new Uint8Array(await crypto.subtle.sign('HMAC', await signer(k), new TextEncoder().encode(JSON.stringify(parts)))))
let line: WebSocket | undefined
/** Listens for phones over the internet. Returns what goes in the code; the same over a reload, so a phone can come back. */
export function listenOnline() {
  const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)))
  const saved = sessionStorage.getItem('sc-online') ?? [random(8), random(12), random(8)].join(':')
  sessionStorage.setItem('sc-online', saved)
  const [name, key, pass] = saved.split(':')
  if (!line) {
    const ws = line = new WebSocket(`wss://0.peerjs.com/peerjs?key=peerjs&id=${name}&token=${pass}&version=1.5.4`)
    const beat = setInterval(() => ws.readyState === 1 && ws.send('{"type":"HEARTBEAT"}'), 5000)
    ws.onclose = () => { clearInterval(beat); line = undefined; setTimeout(listenOnline, 3000) }
    ws.onmessage = async e => {
      try {
        const { type, src, payload: o } = JSON.parse(e.data)
        if (type !== 'OFFER' || o.metadata.sign !== await sign(key, 'offer', o.connectionId, o.metadata.id, o.metadata.name, o.sdp.sdp)) return // not from a phone that scanned this code
        await takePhone({ n: 0, w: '', id: o.metadata.id.slice(0, 64), name: o.metadata.name.slice(0, 40), sdp: o.sdp.sdp }, async sdp => ws.send(JSON.stringify({ type: 'ANSWER', dst: src, payload: { type: 'media', connectionId: o.connectionId, sdp: { type: 'answer', sdp }, metadata: { sign: await sign(key, 'answer', o.connectionId, sdp) } } })))
      } catch { /* not a phone's note */ }
    }
  }
  return `${name}:${key}`
}
/** The Windows app: the same, with names worked out from its own code, so the code stays short enough to scan easily. */
export async function listenBoth(key: string) {
  const h = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${key}:${windowId()}`)))), saved = [h.slice(0, 16), h.slice(16, 40), h.slice(40, 56)].join(':')
  if (sessionStorage.getItem('sc-online') !== saved) { sessionStorage.setItem('sc-online', saved); line?.close() } // the app was restarted: listen under the new name
  listenOnline()
}
if (typeof sessionStorage !== 'undefined' && !new URLSearchParams(location.search).has('view') && sessionStorage.getItem('sc-online')) listenOnline()

export async function takePhone(o: { n: number; w: string; id: string; name: string; sdp: string }, reply?: (sdp: string) => Promise<unknown>) {
  if (!reply && o.w !== windowId()) return
  const say = () => dispatchEvent(new Event('sc-phones')), pc = new RTCPeerConnection(reply && { iceServers: STUN }), old = mine.get(o.id)
  const taken = [...mine.values()].filter(p => p.id !== o.id).map(p => p.name)
  let name = old?.name ?? o.name
  for (let i = 2; taken.includes(name); i++) name = `${o.name} ${i}`
  const p: Phone = { id: o.id, name, on: false, stream: new MediaStream(), pc }
  pc.ontrack = e => { p.stream = e.streams[0] ?? new MediaStream([e.track]) }
  pc.ondatachannel = e => { p.talk = e.channel; if (out) goodbye(o.id, pc, e.channel); e.channel.onclose = () => { pc.close(); p.on = false; say() } } // the phone's page was closed
  pc.onconnectionstatechange = () => {
    if (mine.get(o.id) !== p) return
    p.on = pc.connectionState === 'connected' || (p.on && pc.connectionState === 'disconnected') // a short gap in the Wi-Fi mends itself
    if (pc.connectionState === 'failed') pc.close()
    say()
  }
  const out = gone.has(o.id) // deleted, but it missed the goodbye: let it in only to say it
  if (!out) { mine.set(o.id, p); old?.pc.close(); say() }
  try {
    await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp })
    await pc.setLocalDescription(await pc.createAnswer())
    await Promise.race([new Promise<void>(r => { pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r() }; if (pc.iceGatheringState === 'complete') r() }), new Promise(r => setTimeout(r, 1500))])
    const nets: { ip: string }[] = await fetch('/api/info').then(r => r.json()).then(i => i.nets, () => []) // the website has no server: nothing to add
    const sdp = withAddresses(pc.localDescription!.sdp, nets.map(x => x.ip))
    await (reply ? reply(sdp) : fetch('/api/phone/answer', { method: 'POST', body: JSON.stringify({ n: o.n, sdp }) }))
  } catch { pc.close(); if (mine.get(o.id) === p) mine.delete(o.id); say() }
}
