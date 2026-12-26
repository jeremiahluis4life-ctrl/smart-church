// Live streaming to YouTube and Facebook without OBS. The stream window (src/Broadcast.tsx) makes H.264 and AAC; this packs them as RTMP, the language both sites take, and sends them over a secure connection.
import { randomBytes } from 'node:crypto'
import net from 'node:net'
import tls from 'node:tls'

const SERVERS = { youtube: 'rtmps://a.rtmps.youtube.com:443/live2', facebook: 'rtmps://live-api-s.facebook.com:443/rtmp' }
const CHUNK = 4096, u24 = n => Buffer.from([n >>> 16 & 255, n >>> 8 & 255, n & 255]), u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b }

// ---- AMF0, how RTMP writes its commands ----
const text = s => { const b = Buffer.from(s); return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]) }
const amf = v => {
  if (v === null) return Buffer.from([5])
  if (typeof v === 'number') { const b = Buffer.alloc(9); b.writeDoubleBE(v, 1); return b }
  if (typeof v === 'boolean') return Buffer.from([1, +v])
  if (typeof v === 'string') return Buffer.concat([Buffer.from([2]), text(v)])
  return Buffer.concat([Buffer.from([3]), ...Object.entries(v).flatMap(([k, x]) => [text(k), amf(x)]), Buffer.from([0, 0, 9])])
}
export const pack = (...values) => Buffer.concat(values.map(amf))
export function unpack(b) {
  let i = 0
  const str = () => { const n = b.readUInt16BE(i); i += 2 + n; return b.toString('utf8', i - n, i) }
  const pairs = () => { const o = {}; while (b.readUIntBE(i, 3) !== 9) { const k = str(); o[k] = value() } i += 3; return o }
  const value = () => {
    const t = b[i++]
    if (t === 0) { i += 8; return b.readDoubleBE(i - 8) }
    if (t === 1) return !!b[i++]
    if (t === 2) return str()
    if (t === 3) return pairs()
    if (t === 8) { i += 4; return pairs() }
    if (t === 5 || t === 6) return null
    throw new Error('unknown value') // the rest of the message can't be read
  }
  const out = []
  try { while (i < b.length) out.push(value()) } catch { /* what was read so far is enough */ }
  return out
}

/** One message, cut into chunks. From 4.6 hours on the time no longer fits its three bytes and is repeated in every chunk. */
export function chunks(channel, type, stream, ts, body) {
  const long = ts >= 0xffffff, ext = long ? [u32(ts)] : [], id = Buffer.alloc(4)
  id.writeUInt32LE(stream)
  const out = [Buffer.from([channel]), u24(long ? 0xffffff : ts), u24(body.length), Buffer.from([type]), id, ...ext]
  for (let i = 0; i < body.length || !i; i += CHUNK) { if (i) out.push(Buffer.from([0xc0 | channel]), ...ext); out.push(body.subarray(i, i + CHUNK)) }
  return Buffer.concat(out)
}

/** Reads the chunks a server sends back into whole messages. */
export function reader(onMessage) {
  let buf = Buffer.alloc(0), size = 128
  const open = new Map()
  return data => {
    buf = Buffer.concat([buf, data])
    while (buf.length) {
      const fmt = buf[0] >> 6, small = buf[0] & 63, base = small === 0 ? 2 : small === 1 ? 3 : 1
      if (buf.length < base) return
      const channel = small === 0 ? 64 + buf[1] : small === 1 ? 64 + buf[1] + buf[2] * 256 : small
      const head = [11, 7, 3, 0][fmt], m = { ...(open.get(channel) ?? { length: 0, type: 0, got: [], have: 0, long: false }) }
      if (buf.length < base + head) return
      if (fmt < 3) m.long = buf.readUIntBE(base, 3) === 0xffffff
      if (fmt < 2) { m.length = buf.readUIntBE(base + 3, 3); m.type = buf[base + 6] }
      if (m.length > 1_000_000) throw new Error('bad answer')
      const at = base + head + (m.long ? 4 : 0), n = Math.min(size, m.length - m.have)
      if (buf.length < at + n) return
      m.got = [...m.got, buf.subarray(at, at + n)]; m.have += n
      buf = buf.subarray(at + n)
      if (m.have < m.length) { open.set(channel, m); continue }
      const body = Buffer.concat(m.got)
      open.set(channel, { ...m, got: [], have: 0 })
      if (m.type === 1 && body.length >= 4) size = Math.max(1, body.readUInt32BE(0) & 0x7fffffff)
      else onMessage(m.type, body)
    }
  }
}

/** One site. Keeps trying to come back when the internet drops, for as long as the stream is on. */
class Site {
  state = 'connecting'; why = ''; since = 0; dropped = 0; tries = 0; refusals = 0
  constructor(name, key, show, changed) { Object.assign(this, { name, key, show, changed }); this.connect() }
  say(state, why = '') { if (this.state !== state || this.why !== why) { this.state = state; this.why = why; this.changed() } }

  connect() {
    const u = new URL((process.env.SC_RTMP || SERVERS[this.name]).replace(/^rtmp/, 'http')), secure = u.protocol === 'https:', port = Number(u.port) || (secure ? 443 : 1935), app = u.pathname.slice(1)
    const opened = Date.now()
    let hand = Buffer.alloc(0), shaken = false, got = 0, told = 0, reached = false
    const s = this.socket = secure ? tls.connect({ host: u.hostname, port, servername: u.hostname }) : net.connect(port, u.hostname)
    this.live = false; this.base = null; this.stuck = 0
    s.setNoDelay(true)
    s.setTimeout(20_000, () => s.destroy()) // a dead line says nothing at all
    const late = setTimeout(() => { if (!this.live) s.destroy() }, 15_000)
    const command = (...v) => s.write(chunks(3, 20, 0, 0, pack(...v)))
    const read = reader((type, body) => {
      if (type === 4 && body.readUInt16BE(0) === 6) return s.write(chunks(2, 4, 0, 0, Buffer.concat([Buffer.from([0, 7]), body.subarray(2)]))) // are you there? yes
      if (type !== 20) return
      const [name, n, , info] = unpack(body)
      if (name === '_result' && n === 1) { command('releaseStream', 2, null, this.key); command('FCPublish', 3, null, this.key); command('createStream', 4, null) }
      else if (name === '_result' && n === 4) { this.stream = info; s.write(chunks(4, 20, info, 0, pack('publish', 5, null, this.key, 'live'))) }
      else if (name === 'onStatus' && info?.code === 'NetStream.Publish.Start') { this.live = true; this.liveAt = Date.now(); clearTimeout(late); this.hello(); this.catchUp(); this.say('live'); this.since ||= Date.now() }
      else if (name === '_error' && n === 1 || name === 'onStatus' && info?.level === 'error') { this.refusals = 9; s.destroy() }
    })
    s.on(secure ? 'secureConnect' : 'connect', () => { reached = true; s.write(Buffer.concat([Buffer.from([3]), u32(0), u32(0), randomBytes(1528)])) })
    s.on('data', d => {
      try {
        got += d.length
        if (shaken && got - told > 500_000) { told = got; s.write(chunks(2, 3, 0, 0, u32(got))) }
        if (shaken) return read(d)
        hand = Buffer.concat([hand, d])
        if (hand.length < 3073) return
        shaken = true
        s.write(Buffer.concat([hand.subarray(1, 1537), chunks(2, 1, 0, 0, u32(CHUNK))]))
        command('connect', 1, { app, type: 'nonprivate', flashVer: 'FMLE/3.0 (compatible; SMAT Church)', tcUrl: `rtmp${secure ? 's' : ''}://${u.host}/${app}` })
        if (hand.length > 3073) read(hand.subarray(3073))
      } catch { s.destroy() }
    })
    s.on('error', () => {})
    s.on('close', () => {
      clearTimeout(late)
      const lasted = this.live && Date.now() - this.liveAt > 8000
      this.live = false
      if (this.over) return
      if (lasted) this.tries = this.refusals = 0
      else if (reached && Date.now() - opened < 12_000) this.refusals++ // it answered, then hung up: that is what a wrong key looks like
      if (this.refusals > 2 && !this.since) return this.end('refused')
      if (this.refusals > 8) return this.end('ended') // it was live before: the site itself stopped taking it
      this.say(this.since ? 'reconnecting' : 'connecting', reached ? '' : 'offline')
      this.retry = setTimeout(() => this.connect(), Math.min(10_000, 1000 * 2 ** this.tries++))
    })
  }

  /** What a player must know first. Said again after every reconnection. */
  hello() {
    const { width, height, fps, bitrate } = this.show.format
    this.write(18, 0, pack('@setDataFrame', 'onMetaData', { width, height, framerate: fps, videocodecid: 7, videodatarate: bitrate / 1000, audiocodecid: 10, audiodatarate: 128, audiosamplerate: 48000, audiosamplesize: 16, stereo: true, encoder: 'SMAT Church' }))
    this.base = null
  }
  /** Starts from the newest whole picture we have, not the next one: that wait would be black. */
  catchUp() { if (this.live && !this.over && this.base === null) for (const p of this.show.recent) this.send(...p) }
  write(type, ts, body) { this.socket.write(chunks(type === 9 ? 6 : 4, type, this.stream, ts, body)) }

  send(kind, ts, data) {
    if (!this.live) return
    // The internet is slower than the stream: leave out pictures up to the next whole one, never the sound.
    const behind = this.socket.writableLength > this.show.format.bitrate / 8 * 3
    if (behind) { this.stuck ||= Date.now(); if (Date.now() - this.stuck > 20_000) return this.socket.destroy() } else this.stuck = 0
    if (this.base === null) { // starts on a whole picture
      if (kind !== 1 || !this.show.video || !this.show.audio) return
      this.base = ts; this.skipping = false
      this.write(9, 0, Buffer.concat([Buffer.from([0x17, 0, 0, 0, 0]), this.show.video]))
      this.write(8, 0, Buffer.concat([Buffer.from([0xaf, 0]), this.show.audio]))
    }
    const at = Math.max(0, ts - this.base)
    if (kind === 4) return this.write(8, at, Buffer.concat([Buffer.from([0xaf, 1]), data]))
    if (kind !== 1 && kind !== 2) return
    if (kind === 1) this.skipping = behind
    else if (behind) this.skipping = true
    if (this.skipping) return void this.dropped++
    this.write(9, at, Buffer.concat([Buffer.from([kind === 1 ? 0x17 : 0x27, 1, 0, 0, 0]), data]))
  }

  end(state = 'ended') {
    this.over = true
    clearTimeout(this.retry)
    if (this.live) { this.socket.write(chunks(3, 20, 0, 0, Buffer.concat([pack('FCUnpublish', 6, null, this.key)]))); this.socket.write(chunks(3, 20, 0, 0, pack('deleteStream', 7, null, this.stream))) }
    this.socket.end()
    setTimeout(s => s.destroy(), 2000, this.socket).unref?.()
    this.say(state)
  }
}

const clean = k => typeof k === 'string' && /^[\x21-\x7e]{4,400}$/.test(k.trim()) ? k.trim() : null

/** One church's stream. The Windows app has one; the website's helper (relay/worker.mjs) has one for each church. */
export function streamer() {
  let show = null, tell = () => {}
  /** What the presenter's window shows. Never holds a key. */
  const status = () => ({ on: !!show && !show.over, id: show?.id, since: show?.since, level: show?.level ?? 0, sites: Object.fromEntries((show?.sites ?? []).map(s => [s.name, { state: s.state, why: s.why, slow: s.dropped > (s.seen ?? 0) }])) })
  const onStatus = f => { tell = f }

  const join = (s, name, key) => new Site(name, clean(key), s, () => show === s && tell(status()))
  function start({ id, sites, format }) {
    const to = Object.entries(sites ?? {}).filter(([n, k]) => Object.hasOwn(SERVERS, n) && clean(k)), f = format ?? {}
    if (!/^[\w-]{6,40}$/.test(id) || !to.length || ![f.width, f.height, f.fps, f.bitrate].every(n => Number.isFinite(n) && n > 0)) return false
    stop()
    const s = show = { id, format: f, since: Date.now(), fed: Date.now(), level: 0, sites: [], video: null, audio: null, recent: [] }
    s.sites = to.map(([name, key]) => join(s, name, key))
    s.watch = setInterval(() => {
      if (Date.now() - s.fed > 15_000 || s.sites.every(x => x.over)) return stop() // its window is gone, or no site takes it
      tell(status())
      s.level = 0 // the loudest since last time
      for (const x of s.sites) x.seen = x.dropped
    }, 2000)
    tell(status())
    return true
  }
  /** Another site during the stream, or one again whose key was refused. */
  function add({ name, key }) {
    const s = show
    if (!s || s.over || !Object.hasOwn(SERVERS, name) || !clean(key) || s.sites.some(x => x.name === name && !x.over)) return false
    s.sites = [...s.sites.filter(x => x.name !== name), join(s, name, key)]
    tell(status())
    return true
  }
  function stop() {
    if (!show || show.over) return
    show.over = true
    clearInterval(show.watch)
    for (const x of show.sites) if (!x.over) x.end()
    tell(status())
  }

  /** Pictures and sound from the stream window: [kind, time in ms, length, bytes] again and again. Kinds: 0 video setup, 1 whole picture, 2 changes, 3 sound setup, 4 sound. */
  function feed(id, buf, level) {
    const s = show
    if (!s || s.over || s.id !== id) return false
    s.fed = Date.now(); s.level = Math.max(s.level, Number(level) || 0)
    for (let i = 0; i + 9 <= buf.length;) {
      const kind = buf[i], ts = buf.readUInt32BE(i + 1), n = buf.readUInt32BE(i + 5), data = buf.subarray(i + 9, i += 9 + n)
      if (data.length !== n) break
      if (kind === 0) { if (s.video?.equals(data)) continue; s.video = Buffer.from(data); for (const x of s.sites) if (x.live && x.base !== null) x.write(9, Math.max(0, ts - x.base), Buffer.concat([Buffer.from([0x17, 0, 0, 0, 0]), s.video])) }
      else if (kind === 3) { const first = !s.audio; s.audio = Buffer.from(data); if (first) for (const x of s.sites) x.catchUp() }
      else {
        for (const x of s.sites) if (!x.over) x.send(kind, ts, data)
        if (kind === 1) s.recent = []
        if (s.recent.length < 600 && (kind === 1 || s.recent.length)) s.recent.push([kind, ts, data]) // about 2 s; the limit is for a sender that never sends another whole picture
      }
    }
    return true
  }
  return { status, onStatus, start, add, stop, feed }
}
