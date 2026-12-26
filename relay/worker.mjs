// The website's way to YouTube and Facebook. Each stream gets its own Relay, which takes the finished pictures and sound over a WebSocket and sends them on with the same code as the Windows app (stream.mjs).
// Stream keys are only held in memory while the stream runs: never stored, never logged, never sent back.
import { DurableObject } from 'cloudflare:workers'
import { streamer } from '../stream.mjs'

const ORIGINS = ['https://jeremiahluis4life-ctrl.github.io', 'http://localhost:5173', 'http://localhost:5174', 'http://localhost:5199']

export class Relay extends DurableObject {
  stream = streamer()
  socket = null

  fetch() {
    const { 0: theirs, 1: ours } = new WebSocketPair()
    ours.accept()
    ours.binaryType = 'arraybuffer'
    this.socket?.close(4000, 'replaced') // the same church, back after its internet dropped
    this.socket = ours
    const tell = s => { try { if (this.socket === ours) ours.send(JSON.stringify(s)) } catch { /* gone: it comes back */ } }
    this.stream.onStatus(tell)
    let id = ''
    ours.addEventListener('message', ({ data }) => {
      if (typeof data !== 'string') { tell(this.stream.feed(id, Buffer.from(data), 0) ? 1 : this.stream.status()); return } // 1: this parcel arrived
      let o
      try { o = JSON.parse(data) } catch { return }
      if (o.do === 'start') {
        id = String(o.id)
        const now = this.stream.status(), going = now.on && now.id === id // still on the air: just go on
        if (!going && (!(o.format?.bitrate <= 8_000_000) || !this.stream.start(o))) return tell({ on: false, level: 0, sites: {}, error: 'Check the stream key' })
        tell(this.stream.status())
      } else if (!id) return
      else if (o.do === 'add') { if (!this.stream.add(o)) tell(this.stream.status()) }
      else if (o.do === 'stop') this.stream.stop()
    })
    return new Response(null, { status: 101, webSocket: theirs })
  }
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') ?? ''
    // shortcut: an Origin check stops other websites, not scripts that fake the header; ask for a signed-in account here once there are accounts.
    if (!ORIGINS.includes(origin)) return new Response('Not allowed', { status: 403 })
    if (req.headers.get('Upgrade') !== 'websocket') return Response.json({ ok: true }, { headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } })
    const id = new URL(req.url).searchParams.get('id') ?? ''
    if (!/^[\w-]{20,40}$/.test(id)) return new Response('Bad id', { status: 400 })
    return env.RELAY.get(env.RELAY.idFromName(id)).fetch(req)
  },
}
